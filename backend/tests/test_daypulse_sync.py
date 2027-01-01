import sqlite3
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from fastapi.testclient import TestClient

from app.db.database import Base, get_db
from app.main import app


def test_daypulse_sync_merges_by_timestamp():
    # Use an isolated in-memory SQLite DB so pytest never mutates the user's live first_principles.db
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        client = TestClient(app)
        res1 = client.post(
            "/api/daypulse/sync",
            json={
                "settings": {"key": "profile", "baselineWeightKg": 95, "updatedAt": "2027-01-04T08:00:00Z"},
                "dailyLogs": [
                    {
                        "date": "2027-01-04",
                        "mode": "campus",
                        "waterMl": 1500,
                        "steps": 4200,
                        "updatedAt": "2027-01-04T12:00:00Z",
                    }
                ],
                "workoutSessions": [],
                "biometrics": [],
            },
        )
        assert res1.status_code == 200
        body1 = res1.json()
        assert any(l["date"] == "2027-01-04" and l["waterMl"] == 1500 for l in body1["dailyLogs"])

        # Older payload must not overwrite newer record
        res2 = client.post(
            "/api/daypulse/sync",
            json={
                "dailyLogs": [
                    {
                        "date": "2027-01-04",
                        "mode": "campus",
                        "waterMl": 500,
                        "steps": 1000,
                        "updatedAt": "2027-01-04T09:00:00Z",
                    }
                ],
                "workoutSessions": [],
                "biometrics": [],
            },
        )
        assert res2.status_code == 200
        body2 = res2.json()
        rec = next(l for l in body2["dailyLogs"] if l["date"] == "2027-01-04")
        assert rec["waterMl"] == 1500

        net = client.get("/api/daypulse/network-info")
        assert net.status_code == 200
        assert net.json()["localUrl"] == "http://localhost:3000"

        alerts = client.get("/api/daypulse/alerts")
        assert alerts.status_code == 200
        assert isinstance(alerts.json().get("alerts"), list)

        # Verify Personal Passcode Lock lifecycle
        st0 = client.get("/api/auth/status")
        assert st0.status_code == 200 and st0.json()["locked"] is False
        set_res = client.put("/api/auth/passcode", json={"current_passcode": "", "new_passcode": "9876"})
        assert set_res.status_code == 200 and set_res.json()["locked"] is True
        verify_bad = client.post("/api/auth/verify", json={"passcode": "0000"})
        assert verify_bad.status_code == 401
        verify_ok = client.post("/api/auth/verify", json={"passcode": "9876"})
        assert verify_ok.status_code == 200 and verify_ok.json()["ok"] is True
        clear_res = client.put("/api/auth/passcode", json={"current_passcode": "9876", "new_passcode": ""})
        assert clear_res.status_code == 200 and clear_res.json()["locked"] is False
    finally:
        app.dependency_overrides.pop(get_db, None)
        Base.metadata.drop_all(bind=engine)
