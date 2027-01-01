from __future__ import annotations

import json
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import IST_ZONE, settings
from app.db.models import (
    AppSetting,
    ArenaProblem,
    ConceptEdge,
    ConceptNode,
    IngestedDocument,
    LessonArtifact,
    PortfolioProject,
    ProjectMilestone,
    ReplanLog,
    StudyBlock,
    Track,
    UserProfile,
)
from app.db.career_seed_data import seed_career_and_exam_pipeline
from app.services.dag_service import add_edge_safe, recompute_unlock_statuses
from app.services.lesson_templates import CURATED_LESSONS, build_default_lesson_for_concept

DEFAULT_RESUME_TEXT = """SURYA ATRISH
M.Tech in Artificial Intelligence & Machine Learning (2025–May 2027) — NIT Uttarakhand
Location: Delhi, India | Open to: Delhi NCR, Bengaluru, Remote (India), Abroad

RESEARCH & PUBLICATIONS
- M.Tech Thesis (Due May 2027): Quantum Machine Learning (QML) for Anomaly Detection (QNN, QSVM, VQC, QRC).
- SCES 2027 Submission: Sequential Ancilla-Reset Quantum Reservoir Computing for Degradation & Anomaly Detection with Online Conformal Calibration.

TECHNICAL SKILLS (CURRENT BASELINE — ACTIVELY REBUILDING TO UNASSISTED PRODUCTION DEPTH)
- Languages: Python (NumPy, SciPy, scikit-learn, PyTorch), SQL (rebuilding), C++ / Java basics
- ML & Research: Anomaly Detection, Time-Series Degradation, Quantum Kernels / VQC / QRC
- Engineering Targets (In Progress): FastAPI, Docker, Git/GitHub CI/CD, Unassisted DSA & Analytical SQL
"""

TARGET_TRACKS_LIST = [
    "Applied AI/ML & Data Science (6–10+ LPA Fresher)",
    "Fraud, Risk & Cybersecurity Anomaly Detection",
    "General AI & CSE Software/Backend Fresher Roles",
    "Quantum Computing & QML R&D",
    "Scientist / Engineer Govt Roles (BARC, DRDO, ISRO, NIC, C-DAC)",
    "Technical & High-Pay Govt Exams (RBI Grade B, SEBI Grade A, AAI ATC, SSC CGL)",
    "Quantitative Finance (Secondary / Exploratory)",
]

# 10 Tracks spanning the 4 Phases (21 Weeks: Jan–May 2027, ~567 hours @ 27 hrs/wk)
TRACKS_SEED = [
    {
        "slug": "phase1-python-swe",
        "title": "Python Mastery, Git/Linux & Production SWE Foundations",
        "priority_weight": 10,
        "phase": 1,
        "target_completion_week": 3,
        "description": "Phase 1 (Weeks 1–5): Revise Python internals (OOP, generators, complexity, packaging) and rebuild Git/GitHub, Linux/Bash, FastAPI, and Docker from zero.",
    },
    {
        "slug": "phase1-sql-zero-to-fraud",
        "title": "SQL & Relational Analytics from Zero to Fraud Queries",
        "priority_weight": 10,
        "phase": 1,
        "target_completion_week": 4,
        "description": "Phase 1 (Weeks 1–5): Rebuild SQL from 1/5 to interview-grade SELECT, JOINs, GROUP BY, CTEs, Window Functions, and banking/UPI anomaly detection queries.",
    },
    {
        "slug": "phase1-dsa-core",
        "title": "Unassisted DSA Core Sprint (Zero-Autocomplete)",
        "priority_weight": 10,
        "phase": 1,
        "target_completion_week": 5,
        "description": "Phase 1 (Weeks 1–5): Rebuild unassisted coding from 0/5 across Arrays, Hashing, Two Pointers, Sliding Window, Stacks/Queues, Linked Lists, and Binary Search.",
    },
    {
        "slug": "phase1-math-statistics",
        "title": "Math Refresh & Zero-to-Hero Statistics",
        "priority_weight": 9,
        "phase": 1,
        "target_completion_week": 5,
        "description": "Phase 1 (Weeks 1–5): Refresh Linear Algebra, Calculus, Probability & Optimization (~40% baseline) and rebuild Hypothesis Testing, p-values, Regression & Combinatorics from zero.",
    },
    {
        "slug": "phase2-classical-ml-anomaly",
        "title": "Classical ML & Anomaly Detection Deep Dive",
        "priority_weight": 10,
        "phase": 2,
        "target_completion_week": 10,
        "description": "Phase 2 (Weeks 6–11): Derive & code Linear/Logistic Regression, Trees/RF/XGBoost, SVM, PCA, Imbalanced PR-AUC metrics, Isolation Forest, One-Class SVM, LOF, Autoencoders, and Time-Series Anomaly Detection.",
    },
    {
        "slug": "phase2-core-cs",
        "title": "Core CS First-Principles (OS, DBMS, CN, COA)",
        "priority_weight": 8,
        "phase": 2,
        "target_completion_week": 11,
        "description": "Phase 2 (Weeks 6–11): Rebuild Core CS from 1/5 for CSE interviews & BARC/ISRO/DRDO/NIC Scientist exams.",
    },
    {
        "slug": "phase3-deep-learning-dsa2",
        "title": "Deep Learning from Scratch & DSA Phase 2 (Trees/Graphs/DP)",
        "priority_weight": 9,
        "phase": 3,
        "target_completion_week": 15,
        "description": "Phase 3 (Weeks 12–16): Matrix backprop, PyTorch, CNN/RNN/Sequence models + Trees, Heaps, Graph BFS/DFS, and Intro Dynamic Programming.",
    },
    {
        "slug": "phase3-qml-thesis-rebuild",
        "title": "Quantum Computing & QML Full Ground-Zero Rebuild",
        "priority_weight": 9,
        "phase": 3,
        "target_completion_week": 16,
        "description": "Phase 3 (Weeks 12–16): Complex Numbers & Hilbert Spaces -> Dirac Notation -> Qubits/Bloch/Gates -> VQC -> QNN, QSVM/Kernels & Ancilla-Reset QRC -> Barren Plateaus & Noise.",
    },
    {
        "slug": "phase4-conversion-viva-exams",
        "title": "Interview Conversion, MTech Viva Defense & Govt Exam Sprints",
        "priority_weight": 9,
        "phase": 4,
        "target_completion_week": 21,
        "description": "Phase 4 (Weeks 17–21): Harsh SCES 2027 & MTech Thesis Viva grilling, full timed mock interviews, and BARC/DRDO/ISRO/RBI/SEBI/AAI exam sprints.",
    },
    {
        "slug": "phase4-quant-finance-optional",
        "title": "Quantitative Finance Foundations (Secondary / Exploratory)",
        "priority_weight": 4,
        "phase": 4,
        "target_completion_week": 21,
        "description": "Optional exploratory track (1/5 baseline): Returns & Volatility Time-Series, Sharpe/VaR/CVaR Risk Metrics, Brainteaser Probability Puzzles, and Walk-Forward Backtesting.",
    },
]

# Concept tuples: (track_slug, slug, title, difficulty, est_minutes, seed_mastery, is_critical)
# Seed masteries mirror Section 1 strictly:
# - Partial familiarity (~35-45%): Python basics, Linear Algebra, Calculus/Optim, Probability, Communication (80%)
# - Rebuild from zero (0-15%): DSA (0%), SWE/Docker/Git (0%), SQL (10-15%), Core CS (10-15%), Stats/Hilbert (5-10%), ML/Anomaly (10-15%), QML (10%), Quant (12%)
CONCEPTS_SEED = [
    # Phase 1: Python & SWE
    ("phase1-python-swe", "python-internals-complexity", "Python Data Model, Generators, Complexity & Clean Typing", 2, 120, 42.0, True),
    ("phase1-python-swe", "git-linux-bash-zero", "Git Branching, Rebasing, Linux Processes & Bash Piping from Zero", 2, 120, 0.0, True),
    ("phase1-python-swe", "fastapi-rest-pydantic", "FastAPI, REST Contracts, Pydantic Validation & Pytest Suites", 3, 150, 0.0, True),
    ("phase1-python-swe", "docker-cicd-deployment", "Docker Containers, Multi-Stage Builds & GitHub Actions CI/CD", 3, 135, 0.0, True),
    # Phase 1: SQL
    ("phase1-sql-zero-to-fraud", "sql-relational-joins", "Relational Algebra, Execution Order & INNER/LEFT/SELF JOINs", 2, 120, 15.0, True),
    ("phase1-sql-zero-to-fraud", "sql-aggregations-ctes", "GROUP BY, HAVING, Conditional Aggregation & Modular CTEs", 2, 120, 10.0, True),
    ("phase1-sql-zero-to-fraud", "sql-window-functions-fraud", "SQL Window Functions (LAG, ROLLING, RANK) for Fraud & Velocity Detection", 3, 160, 5.0, True),
    # Phase 1: DSA Core (0% baseline!)
    ("phase1-dsa-core", "dsa-arrays-hashing", "Dynamic Arrays, Prefix Sums & Hash-Map Invariants", 2, 150, 0.0, True),
    ("phase1-dsa-core", "dsa-two-pointers-sliding-window", "Two Pointers & Monotonic Sliding Window Patterns", 3, 180, 0.0, True),
    ("phase1-dsa-core", "dsa-stacks-queues-monotonic", "Stacks, Queues & Monotonic Deque Stream Windows", 3, 150, 0.0, True),
    ("phase1-dsa-core", "dsa-linked-lists-pointers", "Linked List Pointer Surgery, Fast/Slow Cycle & LRU Cache", 3, 150, 0.0, True),
    ("phase1-dsa-core", "dsa-binary-search-answer-space", "Binary Search on Arrays & Monotonic Answer Spaces", 3, 150, 0.0, True),
    # Phase 1: Math & Stats
    ("phase1-math-statistics", "math-linear-algebra-svd", "Vector Spaces, Eigen-Decomposition, PSD Matrices & SVD Refresh", 3, 135, 40.0, True),
    ("phase1-math-statistics", "math-calculus-convex-optim", "Multivariable Gradients, Jacobians, Hessians & Convexity Refresh", 3, 120, 38.0, True),
    ("phase1-math-statistics", "math-probability-bayes", "Random Variables, Expectation, Covariance & Bayes' Theorem Refresh", 2, 120, 40.0, True),
    ("phase1-math-statistics", "stats-hypothesis-pvalues", "Sampling Distributions, Hypothesis Testing, p-Values & Confidence Intervals", 3, 165, 5.0, True),
    ("phase1-math-statistics", "math-discrete-combinatorics", "Discrete Math, Counting, Recurrences & Graph Theory Basics", 2, 135, 8.0, True),
    # Phase 2: Classical ML & Anomaly Detection
    ("phase2-classical-ml-anomaly", "ml-linear-logistic-scratch", "Linear, Ridge & Logistic Regression + MLE Cross-Entropy from Scratch", 3, 160, 15.0, True),
    ("phase2-classical-ml-anomaly", "ml-trees-ensembles-xgboost", "Decision Trees, Random Forests & Second-Order Gradient Boosted Trees", 3, 165, 12.0, True),
    ("phase2-classical-ml-anomaly", "ml-svm-kernels-pca", "Max-Margin Dual SVM, Mercer Kernels (RBF) & PCA Spectral Projection", 4, 165, 12.0, True),
    ("phase2-classical-ml-anomaly", "ml-imbalanced-metrics-calibration", "Precision-Recall AUC, ROC Traps, Cost-Sensitive Thresholds & Conformal Calibration", 3, 135, 15.0, True),
    ("phase2-classical-ml-anomaly", "anomaly-isolation-forest", "Isolation Forest & Anomaly Path-Length Geometry", 3, 150, 12.0, True),
    ("phase2-classical-ml-anomaly", "anomaly-ocsvm-lof-timeseries", "One-Class SVM, Local Outlier Factor & Time-Series CUSUM/Residual Detection", 4, 180, 10.0, True),
    # Phase 2: Core CS
    ("phase2-core-cs", "cs-dbms-indexing-acid", "DBMS B+ Tree Indexing, Query Plans, Transactions & MVCC Isolation", 3, 150, 12.0, True),
    ("phase2-core-cs", "cs-os-processes-virtual-memory", "OS Processes, Threads, Locks/Deadlocks, Paging & Virtual Memory", 3, 150, 10.0, True),
    ("phase2-core-cs", "cs-networks-tcp-tls-http", "Computer Networks: TCP Congestion/Flow Control, DNS, TLS & HTTP/2", 3, 135, 10.0, True),
    ("phase2-core-cs", "cs-coa-caches-pipelining", "Computer Organization: IEEE-754 Floats, Cache Hierarchy & CPU Pipelining", 2, 120, 10.0, False),
    # Phase 3: Deep Learning & DSA Phase 2
    ("phase3-deep-learning-dsa2", "dl-backprop-pytorch-scratch", "Matrix Backpropagation, Autograd Mechanics, Initialization & AdamW", 4, 180, 12.0, True),
    ("phase3-deep-learning-dsa2", "dl-autoencoders-sequence-models", "Reconstruction Autoencoders, TCN/RNNs & Attention for Sequence Anomalies", 4, 180, 10.0, True),
    ("phase3-deep-learning-dsa2", "dsa-trees-bst-heaps", "Binary Trees, BST Invariants, Priority Queues / Top-K Heaps", 3, 165, 0.0, True),
    ("phase3-deep-learning-dsa2", "dsa-graphs-bfs-dfs-topo", "Graph Traversals (BFS/DFS), Topological Sort & Shortest Paths", 4, 180, 0.0, True),
    ("phase3-deep-learning-dsa2", "dsa-dynamic-programming-core", "Dynamic Programming from Recurrence + Memoization to Tabulation", 4, 180, 0.0, True),
    # Phase 3: Quantum & QML Full Rebuild
    ("phase3-qml-thesis-rebuild", "qml-complex-hilbert-dirac", "Complex Inner-Product Hilbert Spaces, Unitary/Hermitian Operators & Dirac Bras/Kets", 3, 165, 8.0, True),
    ("phase3-qml-thesis-rebuild", "qml-qubits-bloch-gates", "Qubits, Hilbert Space Geometry, Bloch Sphere & Single-Qubit Unitary Gates", 3, 150, 10.0, True),
    ("phase3-qml-thesis-rebuild", "qml-entanglement-density-partial-trace", "Tensor Products, Entanglement, Density Matrices & Partial Trace (CPTP)", 4, 180, 10.0, True),
    ("phase3-qml-thesis-rebuild", "qml-vqc-qnn-parameter-shift", "Variational Quantum Circuits (VQC), QNNs & Exact Parameter-Shift Gradients", 4, 165, 10.0, True),
    ("phase3-qml-thesis-rebuild", "qml-qsvm-quantum-kernels", "Quantum Feature Maps, Fidelity Quantum Kernels (PQK/QSVM) & Classical RBF Parity", 4, 165, 10.0, True),
    ("phase3-qml-thesis-rebuild", "qml-qrc-ancilla-reset", "Quantum Reservoir Computing (QRC) & Partial Ancilla-Reset Fading Memory", 5, 180, 12.0, True),
    ("phase3-qml-thesis-rebuild", "qml-barren-plateaus-shot-noise", "Barren Plateaus, Finite-Shot Variance, ZNE Bias-Variance & Honest Classical Trade-offs", 4, 150, 10.0, True),
    # Phase 4: Conversion, Viva & Exams
    ("phase4-conversion-viva-exams", "viva-thesis-sces2027-defense", "Unassisted MTech Thesis & SCES 2027 End-to-End Equation & Code Viva Defense", 4, 180, 20.0, True),
    ("phase4-conversion-viva-exams", "interview-ml-system-design-comm", "ML & Fraud System Design + High-Clarity Technical Communication (4/5 Leverage)", 3, 135, 80.0, True),
    ("phase4-conversion-viva-exams", "exam-sprint-scientist-govt", "BARC / DRDO / ISRO / NIC / RBI-SEBI High-Yield Mixed Numerical Mock Sprint", 3, 180, 15.0, True),
    # Phase 4: Optional Quant Finance
    ("phase4-quant-finance-optional", "quant-returns-volatility-risk", "Log-Returns, EWMA/GARCH Volatility, Sharpe Ratio, VaR & Expected Shortfall", 3, 150, 15.0, False),
    ("phase4-quant-finance-optional", "quant-markov-backtesting-hygiene", "Markov Chains, Stopping-Time Puzzles & Leakage-Free Walk-Forward Backtesting", 4, 150, 10.0, False),
]

# Directed Prerequisite Edges: (prereq_slug, dependent_slug, relation_type)
EDGES_SEED = [
    ("python-internals-complexity", "git-linux-bash-zero", "recommended"),
    ("python-internals-complexity", "fastapi-rest-pydantic", "hard_prereq"),
    ("git-linux-bash-zero", "docker-cicd-deployment", "hard_prereq"),
    ("fastapi-rest-pydantic", "docker-cicd-deployment", "hard_prereq"),
    ("sql-relational-joins", "sql-aggregations-ctes", "hard_prereq"),
    ("sql-aggregations-ctes", "sql-window-functions-fraud", "hard_prereq"),
    ("sql-relational-joins", "cs-dbms-indexing-acid", "recommended"),
    ("python-internals-complexity", "dsa-arrays-hashing", "hard_prereq"),
    ("dsa-arrays-hashing", "dsa-two-pointers-sliding-window", "hard_prereq"),
    ("dsa-arrays-hashing", "dsa-stacks-queues-monotonic", "hard_prereq"),
    ("dsa-arrays-hashing", "dsa-linked-lists-pointers", "hard_prereq"),
    ("dsa-two-pointers-sliding-window", "dsa-binary-search-answer-space", "recommended"),
    ("math-discrete-combinatorics", "dsa-trees-bst-heaps", "recommended"),
    ("dsa-stacks-queues-monotonic", "dsa-trees-bst-heaps", "hard_prereq"),
    ("dsa-trees-bst-heaps", "dsa-graphs-bfs-dfs-topo", "hard_prereq"),
    ("dsa-binary-search-answer-space", "dsa-dynamic-programming-core", "hard_prereq"),
    ("math-linear-algebra-svd", "ml-linear-logistic-scratch", "hard_prereq"),
    ("math-calculus-convex-optim", "ml-linear-logistic-scratch", "hard_prereq"),
    ("math-probability-bayes", "stats-hypothesis-pvalues", "hard_prereq"),
    ("stats-hypothesis-pvalues", "ml-imbalanced-metrics-calibration", "hard_prereq"),
    ("ml-linear-logistic-scratch", "ml-trees-ensembles-xgboost", "recommended"),
    ("ml-linear-logistic-scratch", "ml-svm-kernels-pca", "hard_prereq"),
    ("math-linear-algebra-svd", "ml-svm-kernels-pca", "hard_prereq"),
    ("ml-trees-ensembles-xgboost", "anomaly-isolation-forest", "hard_prereq"),
    ("ml-svm-kernels-pca", "anomaly-ocsvm-lof-timeseries", "hard_prereq"),
    ("anomaly-isolation-forest", "anomaly-ocsvm-lof-timeseries", "recommended"),
    ("ml-linear-logistic-scratch", "dl-backprop-pytorch-scratch", "hard_prereq"),
    ("math-calculus-convex-optim", "dl-backprop-pytorch-scratch", "hard_prereq"),
    ("dl-backprop-pytorch-scratch", "dl-autoencoders-sequence-models", "hard_prereq"),
    ("math-linear-algebra-svd", "qml-complex-hilbert-dirac", "hard_prereq"),
    ("qml-complex-hilbert-dirac", "qml-qubits-bloch-gates", "hard_prereq"),
    ("qml-qubits-bloch-gates", "qml-entanglement-density-partial-trace", "hard_prereq"),
    ("qml-entanglement-density-partial-trace", "qml-vqc-qnn-parameter-shift", "hard_prereq"),
    ("qml-entanglement-density-partial-trace", "qml-qsvm-quantum-kernels", "hard_prereq"),
    ("ml-svm-kernels-pca", "qml-qsvm-quantum-kernels", "hard_prereq"),
    ("qml-entanglement-density-partial-trace", "qml-qrc-ancilla-reset", "hard_prereq"),
    ("qml-vqc-qnn-parameter-shift", "qml-barren-plateaus-shot-noise", "hard_prereq"),
    ("qml-qrc-ancilla-reset", "qml-barren-plateaus-shot-noise", "recommended"),
    ("qml-barren-plateaus-shot-noise", "viva-thesis-sces2027-defense", "hard_prereq"),
    ("anomaly-ocsvm-lof-timeseries", "viva-thesis-sces2027-defense", "hard_prereq"),
    ("cs-os-processes-virtual-memory", "exam-sprint-scientist-govt", "recommended"),
    ("cs-dbms-indexing-acid", "exam-sprint-scientist-govt", "recommended"),
    ("stats-hypothesis-pvalues", "quant-returns-volatility-risk", "hard_prereq"),
    ("quant-returns-volatility-risk", "quant-markov-backtesting-hygiene", "hard_prereq"),
]


BANKING_SQL_SCHEMA = """
CREATE TABLE accounts (
    account_id INTEGER PRIMARY KEY,
    customer_name TEXT NOT NULL,
    city TEXT NOT NULL,
    kyc_tier TEXT NOT NULL
);
CREATE TABLE transactions (
    txn_id INTEGER PRIMARY KEY,
    account_id INTEGER NOT NULL,
    txn_ts TEXT NOT NULL,
    minute_bucket INTEGER NOT NULL,
    amount REAL NOT NULL,
    channel TEXT NOT NULL,
    status TEXT NOT NULL,
    is_flagged_fraud INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY(account_id) REFERENCES accounts(account_id)
);
"""

BANKING_SQL_SEED = """
INSERT INTO accounts VALUES
(101, 'Aarav Sharma', 'Delhi', 'TIER_2'),
(102, 'Meera Nair', 'Bengaluru', 'TIER_3'),
(103, 'Rohan Verma', 'Delhi', 'TIER_1'),
(104, 'Kavya Iyer', 'Mumbai', 'TIER_3'),
(105, 'Devansh Rao', 'Hyderabad', 'TIER_1');

INSERT INTO transactions VALUES
(1, 101, '2026-12-20 10:01', 601, 1200.0, 'UPI', 'SUCCESS', 0),
(2, 101, '2026-12-20 10:03', 603, 1500.0, 'UPI', 'SUCCESS', 0),
(3, 101, '2026-12-20 10:04', 604, 48000.0, 'UPI', 'SUCCESS', 1),
(4, 102, '2026-12-20 11:10', 670, 3200.0, 'CARD', 'SUCCESS', 0),
(5, 102, '2026-12-20 11:25', 685, 2900.0, 'CARD', 'FAILED', 0),
(6, 103, '2026-12-20 12:00', 720, 9500.0, 'UPI', 'SUCCESS', 0),
(7, 103, '2026-12-20 12:02', 722, 18500.0, 'UPI', 'SUCCESS', 1),
(8, 103, '2026-12-20 12:04', 724, 27000.0, 'UPI', 'SUCCESS', 1),
(9, 104, '2026-12-20 14:15', 855, 500.0, 'UPI', 'SUCCESS', 0);
"""

ECOM_EMP_SQL_SCHEMA = """
CREATE TABLE employees (
    emp_id INTEGER PRIMARY KEY,
    emp_name TEXT NOT NULL,
    dept TEXT NOT NULL,
    manager_id INTEGER,
    salary REAL NOT NULL
);
CREATE TABLE orders (
    order_id INTEGER PRIMARY KEY,
    customer_id INTEGER NOT NULL,
    order_date TEXT NOT NULL,
    category TEXT NOT NULL,
    order_total REAL NOT NULL
);
"""

ECOM_EMP_SQL_SEED = """
INSERT INTO employees VALUES
(1, 'Neha Gupta', 'AI_ML', NULL, 28.0),
(2, 'Arjun Mehta', 'AI_ML', 1, 14.5),
(3, 'Priya Singh', 'AI_ML', 1, 16.0),
(4, 'Vikram Das', 'RISK', 1, 22.0),
(5, 'Sana Khan', 'RISK', 4, 11.0),
(6, 'Kabir Joshi', 'RISK', 4, 13.5),
(7, 'isha Roy', 'PLATFORM', 1, 19.0);

INSERT INTO orders VALUES
(1001, 501, '2026-11-01', 'Electronics', 15000.0),
(1002, 501, '2026-11-08', 'Books', 800.0),
(1003, 501, '2026-11-20', 'Electronics', 22000.0),
(1004, 502, '2026-11-03', 'Grocery', 1800.0),
(1005, 502, '2026-11-04', 'Grocery', 2100.0),
(1006, 503, '2026-11-15', 'Electronics', 64000.0);
"""


ARENA_PROBLEMS_SEED = [
    # --- 15 PYTHON / DSA / ML-FROM-SCRATCH PROBLEMS ---
    {
        "slug": "py-two-sum-indices",
        "title": "1. Hash-Map Pair Sum Indices",
        "language": "python",
        "category": "dsa",
        "difficulty": "easy",
        "concept_slug": "dsa-arrays-hashing",
        "time_limit_minutes": 15,
        "description_md": "Given an integer list `nums` and integer `target`, return `[i, j]` (`i < j`) such that `nums[i] + nums[j] == target` in `O(N)` time using a single pass hash map. Return `[-1, -1]` if no pair exists.",
        "starter_code": "def two_sum_indices(nums: list[int], target: int) -> list[int]:\n    # Write your O(N) solution without autocomplete\n    pass\n",
        "hints": [
            "What complement value `need = target - x` must have appeared earlier for index `j` to complete a pair?",
            "Maintain `seen: dict[int, int]` mapping value -> earliest index.",
            "Check `if need in seen:` BEFORE inserting `nums[j]` so you never reuse the same index twice.",
        ],
        "test_spec": {
            "entry_fn": "two_sum_indices",
            "tests": [
                {"name": "Basic match", "args": [[2, 7, 11, 15], 9], "expected": [0, 1]},
                {"name": "Duplicate elements", "args": [[3, 3], 6], "expected": [0, 1]},
                {"name": "Negative numbers", "args": [[-4, 9, 1, -2], -6], "expected": [0, 3]},
                {"name": "No solution", "args": [[1, 2, 3], 99], "expected": [-1, -1]},
            ],
        },
    },
    {
        "slug": "py-subarray-sum-equals-k",
        "title": "2. Prefix-Sum Subarray Count Equals K",
        "language": "python",
        "category": "dsa",
        "difficulty": "medium",
        "concept_slug": "dsa-arrays-hashing",
        "time_limit_minutes": 20,
        "description_md": "Given an integer list `nums` (may contain negatives and zeros) and `k`, return the total number of contiguous subarrays whose sum equals `k` in `O(N)` time.",
        "starter_code": "def count_subarrays_k(nums: list[int], k: int) -> int:\n    pass\n",
        "hints": [
            "Why does a sliding window fail here? Because negative numbers break monotonicity.",
            "Let `P[r]` be the prefix sum up to `r`. A subarray `(l..r)` sums to `k` iff `P[l-1] == P[r] - k`.",
            "Seed a frequency dictionary with `{0: 1}` for subarrays starting at index 0.",
        ],
        "test_spec": {
            "entry_fn": "count_subarrays_k",
            "tests": [
                {"name": "Simple ones", "args": [[1, 1, 1], 2], "expected": 2},
                {"name": "With negatives & zero", "args": [[1, -1, 0], 0], "expected": 3},
                {"name": "Mixed burst", "args": [[3, 4, 7, 2, -3, 1, 4, 2], 7], "expected": 4},
            ],
        },
    },
    {
        "slug": "py-longest-unique-window",
        "title": "3. Longest Substring Without Repeating Characters",
        "language": "python",
        "category": "dsa",
        "difficulty": "medium",
        "concept_slug": "dsa-two-pointers-sliding-window",
        "time_limit_minutes": 20,
        "description_md": "Return the length of the longest contiguous substring of `s` containing no duplicate characters in `O(N)` time.",
        "starter_code": "def longest_unique_substring(s: str) -> int:\n    pass\n",
        "hints": [
            "Maintain a window `[left, right]` with the invariant that all characters inside `[left, right]` are unique.",
            "Store each character's most recent index `last_pos[ch]`.",
            "When `ch` repeats inside the active window (`last_pos[ch] >= left`), jump `left = last_pos[ch] + 1`.",
        ],
        "test_spec": {
            "entry_fn": "longest_unique_substring",
            "tests": [
                {"name": "Classic abcabcbb", "args": ["abcabcbb"], "expected": 3},
                {"name": "All identical", "args": ["bbbb"], "expected": 1},
                {"name": "Empty string", "args": [""], "expected": 0},
                {"name": "Jump trap abba", "args": ["abba"], "expected": 2},
            ],
        },
    },
    {
        "slug": "py-sliding-window-max-anomaly",
        "title": "4. Monotonic Deque Rolling Window Maximum",
        "language": "python",
        "category": "dsa",
        "difficulty": "hard",
        "concept_slug": "dsa-stacks-queues-monotonic",
        "time_limit_minutes": 25,
        "description_md": "Given sensor stream `nums` and window size `k` (`1 <= k <= len(nums)`), return a list of the maximum value in each sliding window of size `k` in strict `O(N)` time.",
        "starter_code": "from collections import deque\n\ndef rolling_window_max(nums: list[int], k: int) -> list[int]:\n    pass\n",
        "hints": [
            "Store indices in a `deque` so you can evict indices `<= i - k` from the front.",
            "Maintain values in strictly decreasing order from front to back of the deque.",
            "Before appending index `i`, pop any back indices `j` with `nums[j] <= nums[i]` since they can never be a future maximum.",
        ],
        "test_spec": {
            "entry_fn": "rolling_window_max",
            "tests": [
                {"name": "Standard stream", "args": [[1, 3, -1, -3, 5, 3, 6, 7], 3], "expected": [3, 3, 5, 5, 6, 7]},
                {"name": "k equals 1", "args": [[4, -2], 1], "expected": [4, -2]},
                {"name": "Decreasing sequence", "args": [[9, 7, 5, 3], 2], "expected": [9, 7, 5]},
            ],
        },
    },
    {
        "slug": "py-valid-brackets-stack",
        "title": "5. Balanced Delimiter Stack Validator",
        "language": "python",
        "category": "dsa",
        "difficulty": "easy",
        "concept_slug": "dsa-stacks-queues-monotonic",
        "time_limit_minutes": 15,
        "description_md": "Given a string `s` containing `'()[]{}'`, return `True` iff all brackets close in the right LIFO order.",
        "starter_code": "def is_valid_brackets(s: str) -> bool:\n    pass\n",
        "hints": [
            "Push opening brackets onto a list stack.",
            "Map each closing bracket `')'`, `']'`, `'}'` to its required opener.",
            "Remember to check both empty-stack pops AND `len(stack) == 0` at the end!",
        ],
        "test_spec": {
            "entry_fn": "is_valid_brackets",
            "tests": [
                {"name": "Nested valid", "args": ["({[]})"], "expected": True},
                {"name": "Crossed invalid", "args": ["([)]"], "expected": False},
                {"name": "Unclosed opener", "args": ["((("], "expected": False},
                {"name": "Lone closer", "args": ["]"], "expected": False},
            ],
        },
    },
    {
        "slug": "py-binary-search-rotated",
        "title": "6. Search in Rotated Sorted Array",
        "language": "python",
        "category": "dsa",
        "difficulty": "medium",
        "concept_slug": "dsa-binary-search-answer-space",
        "time_limit_minutes": 20,
        "description_md": "Distinct sorted array `nums` was rotated at an unknown pivot. Return the index of `target` in `O(log N)` time, or `-1` if absent.",
        "starter_code": "def search_rotated(nums: list[int], target: int) -> int:\n    pass\n",
        "hints": [
            "At any midpoint `mid`, at least ONE of the two halves `[lo..mid]` or `[mid..hi]` is guaranteed to be strictly sorted.",
            "Test `nums[lo] <= nums[mid]` to check if the left half is sorted.",
            "Check if `target` lies inside the sorted half's endpoints; otherwise discard that half.",
        ],
        "test_spec": {
            "entry_fn": "search_rotated",
            "tests": [
                {"name": "Found right half", "args": [[4, 5, 6, 7, 0, 1, 2], 0], "expected": 4},
                {"name": "Absent element", "args": [[4, 5, 6, 7, 0, 1, 2], 3], "expected": -1},
                {"name": "Single element", "args": [[1], 1], "expected": 0},
            ],
        },
    },
    {
        "slug": "py-min-capacity-binary-search",
        "title": "7. Monotonic Answer-Space Binary Search (Batch Worker Capacity)",
        "language": "python",
        "category": "dsa",
        "difficulty": "medium",
        "concept_slug": "dsa-binary-search-answer-space",
        "time_limit_minutes": 25,
        "description_md": "Given ordered job sizes `weights` and `days`, find the minimum daily server capacity `C` needed to process all jobs in order within `days` days.",
        "starter_code": "def min_server_capacity(weights: list[int], days: int) -> int:\n    pass\n",
        "hints": [
            "What are the tightest lower and upper bounds on capacity `C`? `lo = max(weights)` and `hi = sum(weights)`.",
            "Write a linear predicate `can_finish(C)` counting greedy days required.",
            "Because `can_finish(C)` is monotonic (`False...False, True...True`), binary search for the first `True`.",
        ],
        "test_spec": {
            "entry_fn": "min_server_capacity",
            "tests": [
                {"name": "1-to-10 in 5 days", "args": [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5], "expected": 15},
                {"name": "3 days split", "args": [[3, 2, 2, 4, 1, 4], 3], "expected": 6},
            ],
        },
    },
    {
        "slug": "py-merge-overlapping-intervals",
        "title": "8. Merge Overlapping Fraud Alert Windows",
        "language": "python",
        "category": "dsa",
        "difficulty": "medium",
        "concept_slug": "dsa-two-pointers-sliding-window",
        "time_limit_minutes": 20,
        "description_md": "Given intervals `[[start, end], ...]`, merge all overlapping or touching (`next_start <= cur_end`) intervals and return sorted disjoint intervals.",
        "starter_code": "def merge_intervals(intervals: list[list[int]]) -> list[list[int]]:\n    pass\n",
        "hints": [
            "Sort intervals by `start` time (`O(N log N)`).",
            "Compare each `[s, e]` against `merged[-1][1]`.",
            "If `s <= merged[-1][1]`, update `merged[-1][1] = max(merged[-1][1], e)`.",
        ],
        "test_spec": {
            "entry_fn": "merge_intervals",
            "tests": [
                {"name": "Standard overlaps", "args": [[[1, 3], [2, 6], [8, 10], [15, 18]]], "expected": [[1, 6], [8, 10], [15, 18]]},
                {"name": "Touching boundary", "args": [[[1, 4], [4, 5]]], "expected": [[1, 5]]},
                {"name": "Nested interval", "args": [[[1, 10], [3, 5]]], "expected": [[1, 10]]},
            ],
        },
    },
    {
        "slug": "py-top-k-frequent-heap",
        "title": "9. Top-K Frequent Error Codes",
        "language": "python",
        "category": "dsa",
        "difficulty": "medium",
        "concept_slug": "dsa-trees-bst-heaps",
        "time_limit_minutes": 20,
        "description_md": "Given integer list `codes` and `k`, return the `k` most frequent codes sorted from highest frequency to lowest (tie-break by smaller code value).",
        "starter_code": "import heapq\nfrom collections import Counter\n\ndef top_k_codes(codes: list[int], k: int) -> list[int]:\n    pass\n",
        "hints": [
            "Count frequencies in `O(N)` with `Counter(codes)`.",
            "Sort or heap-select using key `(-freq, code)` so higher frequency and smaller tie-break come first.",
            "Return the first `k` codes.",
        ],
        "test_spec": {
            "entry_fn": "top_k_codes",
            "tests": [
                {"name": "Distinct frequencies", "args": [[1, 1, 1, 2, 2, 3], 2], "expected": [1, 2]},
                {"name": "Tie-break by code", "args": [[4, 4, 2, 2, 9], 2], "expected": [2, 4]},
            ],
        },
    },
    {
        "slug": "py-course-prereq-dag-cycle",
        "title": "10. Prerequisite DAG Cycle Checker (Kahn's Algorithm)",
        "language": "python",
        "category": "dsa",
        "difficulty": "medium",
        "concept_slug": "dsa-graphs-bfs-dfs-topo",
        "time_limit_minutes": 25,
        "description_md": "Given `num_nodes` (`0..num_nodes-1`) and directed edges `edges = [[u, v], ...]` (`u -> v`), return `True` iff the graph is a valid acyclic DAG.",
        "starter_code": "from collections import deque\n\ndef is_valid_dag(num_nodes: int, edges: list[list[int]]) -> bool:\n    pass\n",
        "hints": [
            "Compute `in_degree[v]` for every node `0..num_nodes-1`.",
            "Push all nodes with `in_degree == 0` into a FIFO queue.",
            "Pop `u`, increment `visited_count`, decrement neighbors' in-degrees; graph is acyclic iff `visited_count == num_nodes`.",
        ],
        "test_spec": {
            "entry_fn": "is_valid_dag",
            "tests": [
                {"name": "Simple 2-node DAG", "args": [2, [[0, 1]]], "expected": True},
                {"name": "2-node cycle", "args": [2, [[0, 1], [1, 0]]], "expected": False},
                {"name": "Diamond DAG", "args": [4, [[0, 1], [0, 2], [1, 3], [2, 3]]], "expected": True},
            ],
        },
    },
    {
        "slug": "py-dp-coin-change-min",
        "title": "11. Minimum Coins Dynamic Programming",
        "language": "python",
        "category": "dsa",
        "difficulty": "medium",
        "concept_slug": "dsa-dynamic-programming-core",
        "time_limit_minutes": 25,
        "description_md": "Given coin denominations `coins` and `amount`, return the fewest coins needed to make `amount`, or `-1` if impossible.",
        "starter_code": "def min_coins(coins: list[int], amount: int) -> int:\n    pass\n",
        "hints": [
            "Define `dp[a]` = fewest coins to sum to `a`, initialized to `amount + 1` (infinity) with `dp[0] = 0`.",
            "Transition: `dp[a] = min(dp[a], 1 + dp[a - c])` for each `c <= a`.",
            "If `dp[amount] > amount`, return `-1`.",
        ],
        "test_spec": {
            "entry_fn": "min_coins",
            "tests": [
                {"name": "Standard 11", "args": [[1, 2, 5], 11], "expected": 3},
                {"name": "Impossible", "args": [[2], 3], "expected": -1},
                {"name": "Zero amount", "args": [[1, 5], 0], "expected": 0},
            ],
        },
    },
    {
        "slug": "py-ml-logistic-step-scratch",
        "title": "12. From-Scratch Regularized Logistic Gradient Step",
        "language": "python",
        "category": "ml_scratch",
        "difficulty": "medium",
        "concept_slug": "ml-linear-logistic-scratch",
        "time_limit_minutes": 25,
        "description_md": "Implement one exact vectorized L2-regularized logistic regression gradient descent update on `X` (`N x D`), `y` (`N,`), weights `w` (`D,`), bias `b`, learning rate `lr`, and L2 penalty `lam` (do NOT regularize bias `b`). Return `[w_new.tolist(), float(b_new)]`.",
        "starter_code": "import numpy as np\n\ndef logistic_gd_step(X: list[list[float]], y: list[float], w: list[float], b: float, lr: float, lam: float):\n    pass\n",
        "hints": [
            "Convert inputs with `np.asarray(..., dtype=float)` and compute `p = 1.0 / (1.0 + np.exp(-(X @ w + b)))`.",
            "Gradient w.r.t. `w` is `(X.T @ (p - y)) / N + lam * w`.",
            "Gradient w.r.t. `b` is `np.mean(p - y)`; update `w_new = w - lr * grad_w` and `b_new = b - lr * grad_b`.",
        ],
        "test_spec": {
            "entry_fn": "logistic_gd_step",
            "tests": [
                {
                    "name": "Zero-init step",
                    "args": [[[1.0, 2.0], [-1.0, -2.0]], [1.0, 0.0], [0.0, 0.0], 0.0, 0.5, 0.1],
                    "expected": [[0.25, 0.5], 0.0],
                    "tol": 1e-5,
                },
                {
                    "name": "With L2 decay",
                    "args": [[[0.0]], [0.5], [2.0], 0.0, 0.1, 0.5],
                    "expected": [[1.9], 0.0],
                    "tol": 1e-5,
                },
            ],
        },
    },
    {
        "slug": "py-ml-robust-mad-anomaly-plot",
        "title": "13. Robust Median/MAD Anomaly Detector + Matplotlib Plot",
        "language": "python",
        "category": "ml_scratch",
        "difficulty": "medium",
        "concept_slug": "anomaly-isolation-forest",
        "time_limit_minutes": 25,
        "description_md": "Given 1D stream `values` and threshold `z_thresh`, compute modified Z-scores `0.6745 * |x - median| / MAD` (where `MAD = median(|x - median|)`), plot the series & threshold with Matplotlib (`plt.plot` / `plt.show()`), and return the sorted list of anomalous indices where modified Z-score `> z_thresh`.",
        "starter_code": "import numpy as np\nimport matplotlib.pyplot as plt\n\ndef mad_anomaly_indices(values: list[float], z_thresh: float = 3.5) -> list[int]:\n    pass\n",
        "hints": [
            "Compute `med = np.median(arr)` and `mad = np.median(np.abs(arr - med))` (guard `mad == 0` with `1e-9`).",
            "Modified Z-score is `0.6745 * np.abs(arr - med) / mad`.",
            "Call `plt.figure()`, `plt.plot(arr)`, and `plt.show()` so the sandbox captures your anomaly diagnostic plot!",
        ],
        "test_spec": {
            "entry_fn": "mad_anomaly_indices",
            "expects_plot": True,
            "tests": [
                {
                    "name": "Single spike detection",
                    "args": [[10.0, 10.2, 9.8, 10.1, 9.9, 45.0, 10.0, 9.95], 3.5],
                    "expected": [5],
                },
                {
                    "name": "Clean Gaussian-like stream",
                    "args": [[1.0, 2.0, 3.0, 2.0, 1.5, 2.5], 3.5],
                    "expected": [],
                },
            ],
        },
    },
    {
        "slug": "py-ml-conformal-quantile-threshold",
        "title": "14. Finite-Sample Split Conformal Anomaly Threshold",
        "language": "python",
        "category": "ml_scratch",
        "difficulty": "medium",
        "concept_slug": "ml-imbalanced-metrics-calibration",
        "time_limit_minutes": 20,
        "description_md": "Given calibration nonconformity scores `cal_scores` of size `n` and miscoverage `alpha` (e.g. `0.05`), return the exact finite-sample conformal quantile `q_hat` defined as the `ceil((n + 1) * (1 - alpha))`-th smallest score (1-indexed; clamp to `max(cal_scores)` if index `> n`).",
        "starter_code": "import math\n\ndef conformal_threshold(cal_scores: list[float], alpha: float = 0.05) -> float:\n    pass\n",
        "hints": [
            "Sort `s = sorted(cal_scores)` of length `n = len(s)`.",
            "Compute 1-based order statistic `k = math.ceil((n + 1) * (1.0 - alpha))`.",
            "Clamp `idx = min(n, max(1, k)) - 1` and return `float(s[idx])`.",
        ],
        "test_spec": {
            "entry_fn": "conformal_threshold",
            "tests": [
                {"name": "n=19 alpha=0.05 -> 19th", "args": [list(range(1, 20)), 0.05], "expected": 19.0},
                {"name": "n=9 alpha=0.2 -> 8th", "args": [[0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9], 0.2], "expected": 0.8},
            ],
        },
    },
    {
        "slug": "py-qml-bloch-pauli-expectations",
        "title": "15. Single-Qubit Ry-Rz Encoding to Bloch Vector (<X>, <Y>, <Z>)",
        "language": "python",
        "category": "ml_scratch",
        "difficulty": "medium",
        "concept_slug": "qml-qubits-bloch-gates",
        "time_limit_minutes": 20,
        "description_md": "Starting from `|0>`, apply `Ry(theta)` followed by `Rz(phi)` (`|\\psi> = Rz(phi) Ry(theta) |0>`). Return `[<X>, <Y>, <Z>]` rounded or accurate to `1e-5` using from-scratch complex matrix multiplication.",
        "starter_code": "import numpy as np\n\ndef bloch_expectations(theta: float, phi: float) -> list[float]:\n    pass\n",
        "hints": [
            "Define `Ry(theta) = [[cos(t/2), -sin(t/2)], [sin(t/2), cos(t/2)]]` and `Rz(phi) = [[exp(-1j*phi/2), 0], [0, exp(1j*phi/2)]]`.",
            "Compute `psi = Rz @ (Ry @ np.array([1.0+0j, 0.0+0j]))`.",
            "Expectation of Pauli `P` is `float(np.real(np.vdot(psi, P @ psi)))`.",
        ],
        "test_spec": {
            "entry_fn": "bloch_expectations",
            "tests": [
                {"name": "|0> pole", "args": [0.0, 1.2], "expected": [0.0, 0.0, 1.0], "tol": 1e-5},
                {"name": "Equator +X", "args": [1.57079632679, 0.0], "expected": [1.0, 0.0, 0.0], "tol": 1e-4},
                {"name": "Equator +Y", "args": [1.57079632679, 1.57079632679], "expected": [0.0, 1.0, 0.0], "tol": 1e-4},
            ],
        },
    },
    # --- 9 SQL PROBLEMS (CORE ANALYTICS TO BANKING FRAUD DETECTION) ---
    {
        "slug": "sql-high-value-upi-success",
        "title": "16. SQL: High-Value Successful UPI Transactions",
        "language": "sql",
        "category": "sql_core",
        "difficulty": "easy",
        "concept_slug": "sql-relational-joins",
        "time_limit_minutes": 12,
        "description_md": "Tables: `accounts(account_id, customer_name, city, kyc_tier)` and `transactions(txn_id, account_id, txn_ts, minute_bucket, amount, channel, status, is_flagged_fraud)`.\n\nReturn `txn_id`, `customer_name`, `city`, and `amount` for all `'SUCCESS'` `'UPI'` transactions with `amount >= 10000`, ordered by `amount DESC`.",
        "starter_code": "SELECT\n    t.txn_id,\n    a.customer_name,\n    a.city,\n    t.amount\nFROM transactions t\n-- Complete JOIN, WHERE, and ORDER BY\n",
        "hints": [
            "INNER JOIN `accounts a ON a.account_id = t.account_id`.",
            "Filter `t.channel = 'UPI' AND t.status = 'SUCCESS' AND t.amount >= 10000`.",
            "Order with `ORDER BY t.amount DESC`.",
        ],
        "test_spec": {
            "schema_sql": BANKING_SQL_SCHEMA,
            "seed_sql": BANKING_SQL_SEED,
            "expected_sql": "SELECT t.txn_id, a.customer_name, a.city, t.amount FROM transactions t JOIN accounts a ON a.account_id = t.account_id WHERE t.channel = 'UPI' AND t.status = 'SUCCESS' AND t.amount >= 10000 ORDER BY t.amount DESC;",
            "order_matters": True,
        },
    },
    {
        "slug": "sql-dormant-accounts-left-join",
        "title": "17. SQL: Accounts With Zero Transactions (Anti-Join)",
        "language": "sql",
        "category": "sql_core",
        "difficulty": "easy",
        "concept_slug": "sql-relational-joins",
        "time_limit_minutes": 12,
        "description_md": "Using `accounts` and `transactions`, return `account_id`, `customer_name`, and `city` for all accounts that have **zero** transactions recorded, ordered by `account_id ASC`.",
        "starter_code": "SELECT a.account_id, a.customer_name, a.city\nFROM accounts a\n-- Use LEFT JOIN ... WHERE t.txn_id IS NULL\n",
        "hints": [
            "Use `LEFT JOIN transactions t ON a.account_id = t.account_id`.",
            "Unmatched accounts have `t.txn_id IS NULL`.",
            "Sort by `a.account_id ASC`.",
        ],
        "test_spec": {
            "schema_sql": BANKING_SQL_SCHEMA,
            "seed_sql": BANKING_SQL_SEED,
            "expected_sql": "SELECT a.account_id, a.customer_name, a.city FROM accounts a LEFT JOIN transactions t ON a.account_id = t.account_id WHERE t.txn_id IS NULL ORDER BY a.account_id ASC;",
            "order_matters": True,
        },
    },
    {
        "slug": "sql-account-fraud-rate-having",
        "title": "18. SQL: Account Volume & Fraud Rate Aggregation",
        "language": "sql",
        "category": "sql_core",
        "difficulty": "medium",
        "concept_slug": "sql-aggregations-ctes",
        "time_limit_minutes": 18,
        "description_md": "For accounts with **at least 2** `'SUCCESS'` transactions, return `account_id`, `txn_count`, `total_volume`, and `fraud_count` (sum of `is_flagged_fraud`) across `'SUCCESS'` transactions, ordered by `total_volume DESC`.",
        "starter_code": "SELECT\n    account_id,\n    COUNT(*) AS txn_count,\n    SUM(amount) AS total_volume,\n    SUM(is_flagged_fraud) AS fraud_count\nFROM transactions\n-- Filter SUCCESS, GROUP BY, HAVING, ORDER BY\n",
        "hints": [
            "Filter `WHERE status = 'SUCCESS'` BEFORE `GROUP BY account_id`.",
            "Filter groups with `HAVING COUNT(*) >= 2`.",
            "Order by `total_volume DESC`.",
        ],
        "test_spec": {
            "schema_sql": BANKING_SQL_SCHEMA,
            "seed_sql": BANKING_SQL_SEED,
            "expected_sql": "SELECT account_id, COUNT(*) AS txn_count, SUM(amount) AS total_volume, SUM(is_flagged_fraud) AS fraud_count FROM transactions WHERE status = 'SUCCESS' GROUP BY account_id HAVING COUNT(*) >= 2 ORDER BY total_volume DESC;",
            "order_matters": True,
        },
    },
    {
        "slug": "sql-fraud-spike-vs-prior-lag",
        "title": "19. SQL Fraud Drill: Sudden 5x Amount Spike Over Previous Transaction (LAG)",
        "language": "sql",
        "category": "sql_fraud",
        "difficulty": "medium",
        "concept_slug": "sql-window-functions-fraud",
        "time_limit_minutes": 22,
        "description_md": "Among `'SUCCESS'` transactions per `account_id` ordered by `minute_bucket ASC`, find every transaction whose `amount` is **strictly greater than 5 times** the immediately preceding successful transaction amount for that same account. Return `txn_id`, `account_id`, `amount`, and `prev_amount`, ordered by `txn_id ASC`.",
        "starter_code": "WITH lagged AS (\n    SELECT\n        txn_id,\n        account_id,\n        amount,\n        LAG(amount) OVER (PARTITION BY account_id ORDER BY minute_bucket ASC) AS prev_amount\n    FROM transactions\n    WHERE status = 'SUCCESS'\n)\nSELECT txn_id, account_id, amount, prev_amount\nFROM lagged\n-- Filter 5x spike\n",
        "hints": [
            "Compute `prev_amount` inside a CTE using `LAG(amount) OVER (PARTITION BY account_id ORDER BY minute_bucket ASC)`.",
            "Exclude NULL `prev_amount` (first transaction of an account).",
            "Filter `WHERE prev_amount IS NOT NULL AND amount > 5.0 * prev_amount` and `ORDER BY txn_id ASC`.",
        ],
        "test_spec": {
            "schema_sql": BANKING_SQL_SCHEMA,
            "seed_sql": BANKING_SQL_SEED,
            "expected_sql": "WITH lagged AS (SELECT txn_id, account_id, amount, LAG(amount) OVER (PARTITION BY account_id ORDER BY minute_bucket ASC) AS prev_amount FROM transactions WHERE status = 'SUCCESS') SELECT txn_id, account_id, amount, prev_amount FROM lagged WHERE prev_amount IS NOT NULL AND amount > 5.0 * prev_amount ORDER BY txn_id ASC;",
            "order_matters": True,
        },
    },
    {
        "slug": "sql-rapid-velocity-5min-window",
        "title": "20. SQL Fraud Drill: Rapid 5-Minute Rolling Velocity Burst (RANGE Window)",
        "language": "sql",
        "category": "sql_fraud",
        "difficulty": "hard",
        "concept_slug": "sql-window-functions-fraud",
        "time_limit_minutes": 25,
        "description_md": "Detect velocity bursts: for `'SUCCESS'` transactions, compute for each row how many `'SUCCESS'` transactions (`burst_cnt`) and total amount (`burst_sum`) the same `account_id` executed in the trailing 5-minute window `[minute_bucket - 5, minute_bucket]`. Return `txn_id`, `account_id`, `burst_cnt`, and `burst_sum` for rows where `burst_cnt >= 3`, ordered by `txn_id ASC`.",
        "starter_code": "WITH velocity AS (\n    SELECT\n        txn_id,\n        account_id,\n        COUNT(*) OVER (\n            PARTITION BY account_id\n            ORDER BY minute_bucket ASC\n            RANGE BETWEEN 5 PRECEDING AND CURRENT ROW\n        ) AS burst_cnt,\n        SUM(amount) OVER (\n            PARTITION BY account_id\n            ORDER BY minute_bucket ASC\n            RANGE BETWEEN 5 PRECEDING AND CURRENT ROW\n        ) AS burst_sum\n    FROM transactions\n    WHERE status = 'SUCCESS'\n)\n-- Select qualifying burst alerts\n",
        "hints": [
            "SQLite supports `ORDER BY minute_bucket ASC RANGE BETWEEN 5 PRECEDING AND CURRENT ROW`!",
            "Filter `WHERE status = 'SUCCESS'` inside the CTE.",
            "In the outer query, filter `WHERE burst_cnt >= 3 ORDER BY txn_id ASC`.",
        ],
        "test_spec": {
            "schema_sql": BANKING_SQL_SCHEMA,
            "seed_sql": BANKING_SQL_SEED,
            "expected_sql": "WITH velocity AS (SELECT txn_id, account_id, COUNT(*) OVER (PARTITION BY account_id ORDER BY minute_bucket ASC RANGE BETWEEN 5 PRECEDING AND CURRENT ROW) AS burst_cnt, SUM(amount) OVER (PARTITION BY account_id ORDER BY minute_bucket ASC RANGE BETWEEN 5 PRECEDING AND CURRENT ROW) AS burst_sum FROM transactions WHERE status = 'SUCCESS') SELECT txn_id, account_id, burst_cnt, burst_sum FROM velocity WHERE burst_cnt >= 3 ORDER BY txn_id ASC;",
            "order_matters": True,
        },
    },
    {
        "slug": "sql-dept-top-2-salaries",
        "title": "21. SQL: Top-2 Earners Per Department (DENSE_RANK)",
        "language": "sql",
        "category": "sql_core",
        "difficulty": "medium",
        "concept_slug": "sql-window-functions-fraud",
        "time_limit_minutes": 18,
        "description_md": "Table: `employees(emp_id, emp_name, dept, manager_id, salary)`.\n\nReturn `dept`, `emp_name`, `salary`, and `rnk` (`DENSE_RANK` by `salary DESC` within each `dept`) for employees with `rnk <= 2`, ordered by `dept ASC, rnk ASC, emp_id ASC`.",
        "starter_code": "WITH ranked AS (\n    SELECT\n        emp_id,\n        dept,\n        emp_name,\n        salary,\n        DENSE_RANK() OVER (PARTITION BY dept ORDER BY salary DESC) AS rnk\n    FROM employees\n)\nSELECT dept, emp_name, salary, rnk\nFROM ranked\n-- Complete WHERE and ORDER BY\n",
        "hints": [
            "Partition by `dept` and order by `salary DESC` in `DENSE_RANK()`.",
            "Filter `WHERE rnk <= 2` in the outer query (window functions cannot appear directly in `WHERE`).",
            "Order by `dept ASC, rnk ASC, emp_id ASC`.",
        ],
        "test_spec": {
            "schema_sql": ECOM_EMP_SQL_SCHEMA,
            "seed_sql": ECOM_EMP_SQL_SEED,
            "expected_sql": "WITH ranked AS (SELECT emp_id, dept, emp_name, salary, DENSE_RANK() OVER (PARTITION BY dept ORDER BY salary DESC) AS rnk FROM employees) SELECT dept, emp_name, salary, rnk FROM ranked WHERE rnk <= 2 ORDER BY dept ASC, rnk ASC, emp_id ASC;",
            "order_matters": True,
        },
    },
    {
        "slug": "sql-earns-more-than-manager- check",
        "title": "22. SQL: Employees vs. Direct Manager Salary Ratio (Self-Join)",
        "language": "sql",
        "category": "sql_core",
        "difficulty": "easy",
        "concept_slug": "sql-relational-joins",
        "time_limit_minutes": 15,
        "description_md": "Using `employees(emp_id, emp_name, dept, manager_id, salary)`, return `emp_name`, `manager_name`, `salary`, and `manager_salary` for every employee who has a manager and earns **at least 55%** of their direct manager's salary (`salary >= 0.55 * manager_salary`), ordered by `salary DESC`.",
        "starter_code": "SELECT\n    e.emp_name,\n    m.emp_name AS manager_name,\n    e.salary,\n    m.salary AS manager_salary\nFROM employees e\n-- Self-join manager m\n",
        "hints": [
            "JOIN `employees m ON e.manager_id = m.emp_id`.",
            "Filter `WHERE e.salary >= 0.55 * m.salary`.",
            "Order by `e.salary DESC`.",
        ],
        "test_spec": {
            "schema_sql": ECOM_EMP_SQL_SCHEMA,
            "seed_sql": ECOM_EMP_SQL_SEED,
            "expected_sql": "SELECT e.emp_name, m.emp_name AS manager_name, e.salary, m.salary AS manager_salary FROM employees e JOIN employees m ON e.manager_id = m.emp_id WHERE e.salary >= 0.55 * m.salary ORDER BY e.salary DESC;",
            "order_matters": True,
        },
    },
    {
        "slug": "sql-customer-running-spend",
        "title": "23. SQL: Customer Cumulative Spend & Order Sequence",
        "language": "sql",
        "category": "sql_core",
        "difficulty": "medium",
        "concept_slug": "sql-window-functions-fraud",
        "time_limit_minutes": 18,
        "description_md": "Using `orders(order_id, customer_id, order_date, category, order_total)`, return `customer_id`, `order_id`, `order_date`, `order_total`, and `cumulative_spend` (running total per `customer_id` ordered by `order_date ASC, order_id ASC`), ordered by `customer_id ASC, order_date ASC, order_id ASC`.",
        "starter_code": "SELECT\n    customer_id,\n    order_id,\n    order_date,\n    order_total,\n    SUM(order_total) OVER (\n        PARTITION BY customer_id\n        ORDER BY order_date ASC, order_id ASC\n    ) AS cumulative_spend\nFROM orders\nORDER BY customer_id ASC, order_date ASC, order_id ASC;\n",
        "hints": [
            "Use `SUM(order_total) OVER (PARTITION BY customer_id ORDER BY order_date ASC, order_id ASC)`.",
            "Include `order_id ASC` in the window `ORDER BY` so same-day orders accumulate deterministically.",
            "Sort final output by `customer_id ASC, order_date ASC, order_id ASC`.",
        ],
        "test_spec": {
            "schema_sql": ECOM_EMP_SQL_SCHEMA,
            "seed_sql": ECOM_EMP_SQL_SEED,
            "expected_sql": "SELECT customer_id, order_id, order_date, order_total, SUM(order_total) OVER (PARTITION BY customer_id ORDER BY order_date ASC, order_id ASC) AS cumulative_spend FROM orders ORDER BY customer_id ASC, order_date ASC, order_id ASC;",
            "order_matters": True,
        },
    },
    {
        "slug": "sql-city-fraud-exposure-cte",
        "title": "24. SQL Fraud Drill: City-Level Fraud Exposure Share (%)",
        "language": "sql",
        "category": "sql_fraud",
        "difficulty": "medium",
        "concept_slug": "sql-aggregations-ctes",
        "time_limit_minutes": 20,
        "description_md": "Join `accounts` and `transactions` (`status = 'SUCCESS'`) to return per `city`: `city`, `total_amount`, `fraud_amount` (sum of `amount` where `is_flagged_fraud = 1`, else `0`), and `fraud_share_pct` (`ROUND(100.0 * fraud_amount / total_amount, 2)`), ordered by `fraud_share_pct DESC, city ASC`.",
        "starter_code": "SELECT\n    a.city,\n    SUM(t.amount) AS total_amount,\n    SUM(CASE WHEN t.is_flagged_fraud = 1 THEN t.amount ELSE 0.0 END) AS fraud_amount,\n    ROUND(\n        100.0 * SUM(CASE WHEN t.is_flagged_fraud = 1 THEN t.amount ELSE 0.0 END) / SUM(t.amount),\n        2\n    ) AS fraud_share_pct\nFROM accounts a\nJOIN transactions t ON a.account_id = t.account_id\nWHERE t.status = 'SUCCESS'\nGROUP BY a.city\nORDER BY fraud_share_pct DESC, a.city ASC;\n",
        "hints": [
            "Filter `t.status = 'SUCCESS'`.",
            "Use `SUM(CASE WHEN t.is_flagged_fraud = 1 THEN t.amount ELSE 0.0 END)` for `fraud_amount`.",
            "Multiply by `100.0` (floating point!) before dividing by `SUM(t.amount)` and wrap in `ROUND(..., 2)`.",
        ],
        "test_spec": {
            "schema_sql": BANKING_SQL_SCHEMA,
            "seed_sql": BANKING_SQL_SEED,
            "expected_sql": "SELECT a.city, SUM(t.amount) AS total_amount, SUM(CASE WHEN t.is_flagged_fraud = 1 THEN t.amount ELSE 0.0 END) AS fraud_amount, ROUND(100.0 * SUM(CASE WHEN t.is_flagged_fraud = 1 THEN t.amount ELSE 0.0 END) / SUM(t.amount), 2) AS fraud_share_pct FROM accounts a JOIN transactions t ON a.account_id = t.account_id WHERE t.status = 'SUCCESS' GROUP BY a.city ORDER BY fraud_share_pct DESC, a.city ASC;",
            "order_matters": True,
        },
    },
]


PORTFOLIO_PROJECTS_SEED = [
    {
        "slug": "proj1-realtime-fraud-anomaly-platform",
        "title": "Project 1: End-to-End Real-Time Fraud & Anomaly Detection System",
        "phase": 2,
        "tech_stack": ["Python 3.12", "scikit-learn", "PyTorch", "SQLite / PostgreSQL", "FastAPI", "Docker", "Pytest", "Next.js / Streamlit"],
        "architecture_spec_md": (
            "### Production Architecture\n"
            "1. **Feature Store & SQL Window Layer:** Rolling 5m/1h velocity, device entropy, and merchant Z-score SQL CTE/window pipeline.\n"
            "2. **From-Scratch + Benchmark Detector Suite:** Isolation Forest, LOF, Logistic/XGBoost supervised baseline, and Split Conformal calibrated threshold ($1 - \\alpha = 0.95$).\n"
            "3. **Low-Latency FastAPI Inference Service:** `/score` (<15ms p99), `/drift-check` (PSI & CUSUM), strict Pydantic contracts, and SQLite/Postgres audit logging.\n"
            "4. **Containerized CI/CD:** Multi-stage `Dockerfile`, `docker-compose.yml`, `pytest` coverage >= 85%, and interactive operator alert dashboard."
        ),
        "git_docker_checklist": [
            "Clean public GitHub repo with architecture diagram & reproducible quickstart",
            "Strict temporal split test proving zero future leakage (PR-AUC & Recall@1%FPR reported)",
            "FastAPI /score & /health endpoints with Pydantic v2 schemas",
            "Pytest unit + integration suite running in GitHub Actions CI",
            "Multi-stage Dockerfile building and passing healthcheck locally",
        ],
        "milestones": [
            (1, "Temporal Feature Pipeline & Leakage-Free SQL Windowing", "Implement rolling transaction velocity features in SQL/Pandas with an automated unit test asserting zero future timestamp leakage.", "Explain how your rolling window feature prevents temporal lookahead leakage at inference timestamp t and why PR-AUC beats ROC-AUC at 0.4% fraud rate."),
            (2, "From-Scratch Isolation Forest + Calibrated Classical Baselines", "Implement Isolation Forest & L2 Logistic/XGBoost benchmark, reporting PR-AUC, Recall@1%FPR, and Split Conformal alert threshold.", "Derive the Isolation Forest path-length score s(x, psi) = 2^(-E[h(x)]/c(psi)) and explain how you selected your false-alarm threshold."),
            (3, "FastAPI Low-Latency Scoring API & Audit Store", "Expose POST /score and GET /alerts backed by SQLite/Postgres with sub-15ms latency and input validation.", "Walk through every step inside POST /score when a malformed or extreme outlier transaction payload arrives."),
            (4, "Operator Triage Dashboard & CUSUM Drift Monitor", "Build an interactive alert inspection view showing top contributing feature Z-scores and sequential CUSUM drift alarms.", "Explain mathematically how two-sided tabular CUSUM detects a subtle mean shift faster than a static 3-sigma rule."),
            (5, "Dockerization, GitHub Actions CI & Interview README Polish", "Package backend + dashboard via multi-stage Dockerfile, wire pytest into GitHub Actions, and write crisp benchmark tables.", "Explain each layer of your Dockerfile, how layer caching speeds rebuilds, and why the container runs as a non-root user."),
        ],
    },
    {
        "slug": "proj2-qml-vs-classical-anomaly-benchmark",
        "title": "Project 2: Reproducible QML vs. Classical Anomaly Detection Benchmark (MTech Thesis & SCES 2027 Companion)",
        "phase": 3,
        "tech_stack": ["Python 3.12", "NumPy / PyTorch Density-Matrix Engine", "scikit-learn", "FastAPI", "Plotly / Matplotlib", "Pytest"],
        "architecture_spec_md": (
            "### Honest Scientific Benchmark Architecture\n"
            "1. **From-Scratch Density-Matrix Engine:** Pure NumPy/PyTorch `float32/complex128` implementation of Fidelity Quantum Kernels (`QSVM/PQK`), `VQC` (with exact Parameter-Shift gradients), and Sequential Ancilla-Reset `QRC` (`1A + n_B` CPTP partial trace).\n"
            "2. **Solver-Matched Classical Controls:** Static Z-Score, PCA-SPE, RBF-SVM, Isolation Forest, and Poly-Ridge / Echo State Network on identical disjoint unit/policy splits.\n"
            "3. **NISQ Shot-Noise & Online Conformal Harness:** Finite-shot Multinomial/Gaussian sampling ($10^3, 10^4, \\infty$ shots), ZNE variance audit, and Online Conformal / CUSUM alarm calibration.\n"
            "4. **Interactive Visual Benchmark App:** Reproducible CLI + interactive Bloch/kernel/ROC-PR explorer ready to demo live in interviews and MTech Viva."
        ),
        "git_docker_checklist": [
            "Zero high-level quantum black-box wrappers required — core state/CPTP math written transparently in NumPy/PyTorch",
            "Automated split-disjointness assertion (max|delta| = 0.0 target leakage check)",
            "Solver-matched classical controls reported candidly alongside QSVM, VQC, and Ancilla-QRC",
            "Finite-shot noise sweep (10^3 vs 10^4 vs exact) with error bars across 5 seeds",
            "1-command reproduction script + Pytest mathematical invariant tests (trace=1, PSD eigenvalues >= 0)",
        ],
        "milestones": [
            (1, "From-Scratch Density Matrix, Partial Trace & Pauli Observable Engine", "Implement state preparation, Ry/Rz/CNOT/Ising unitaries, partial trace Tr_A, and unit tests verifying Tr(rho)=1 and Hermitian PSD spectrum.", "Write down how partial trace Tr_A acts on a 2-qubit block matrix [[A, B], [C, D]] and why CPTP evolution preserves trace 1."),
            (2, "Fidelity Quantum Kernel (QSVM) vs. Tuned Classical RBF-SVM", "Compute Gram matrix K_ij = Tr(rho(x_i) rho(x_j)), train One-Class / binary SVM, and benchmark against hyperparameter-matched RBF-SVM.", "Explain when a quantum fidelity kernel degenerates toward identity as qubit count grows (exponential concentration) and how bandwidth scaling mitigates it."),
            (3, "Variational Quantum Circuit (VQC) & Exact Parameter-Shift Gradients", "Implement multi-layer hardware-efficient VQC anomaly scorer trained with exact pi/2 parameter-shift gradients and plot gradient variance vs depth.", "Derive the pi/2 parameter-shift rule for generator exp(-i theta P / 2) where P^2 = I and explain why finite differences fail under shot noise."),
            (4, "Sequential Ancilla-Reset QRC + Convex Ridge & Online Conformal Alarm", "Implement 1A+4B sequential ancilla-reset reservoir, 1- & 2-body Pauli readout, Ridge solver, and Online Conformal/CUSUM alarm calibration.", "Explain how ancilla reset establishes fading memory (contraction eta < 1) while closed-form Ridge avoids VQC barren plateaus."),
            (5, "5-Seed NISQ Shot-Noise Audit, Reproducible Repo & Viva Demo UI", "Run 5-seed evaluation across exact vs 10^3/10^4 shots, generate publication figures, and verify 100% reproducibility via pytest + README.", "Summarize candidly where QRC/QSVM outperforms, matches, or trails classical controls under finite 10^4-shot budgets."),
        ],
    },
]


def _add_minutes(hhmm: str, mins: int) -> str:
    dt = datetime.strptime(hhmm, "%H:%M") + timedelta(minutes=mins)
    return dt.strftime("%H:%M")


def generate_study_blocks_for_date(
    db: Session,
    target_date_str: str,
    profile: UserProfile,
    override_hours: float | None = None,
    energy_level: str = "Medium",
) -> list[StudyBlock]:
    """Deterministically build IST study blocks for a given date if none exist (or when regenerating)."""
    dt = datetime.strptime(target_date_str, "%Y-%m-%d")
    is_weekend = dt.weekday() >= 5
    avail_hours = override_hours if override_hours is not None else (
        profile.weekend_hours if is_weekend else profile.weekday_hours
    )
    total_mins = max(30, int(round(avail_hours * 60)))
    cursor_time = profile.weekend_start_time if is_weekend else profile.weekday_start_time

    # Pick top available / needs_remediation / in_progress concepts prioritized by critical path & track weight
    stmt = (
        select(ConceptNode, Track)
        .join(Track, ConceptNode.track_id == Track.id)
        .order_by(
            ConceptNode.is_critical_path.desc(),
            Track.phase.asc(),
            Track.priority_weight.desc(),
            ConceptNode.mastery_score.asc(),
            ConceptNode.id.asc(),
        )
    )
    rows = db.execute(stmt).all()
    remediation_nodes = [c for c, _t in rows if c.status == "needs_remediation"]
    due_reviews = [
        c for c, _t in rows
        if c.next_review_date and c.next_review_date <= target_date_str and c.status != "locked"
    ]
    active_pool = [
        (c, t) for c, t in rows
        if c.status in {"available", "in_progress"} and c.mastery_score < 85.0
    ]
    if energy_level == "Low":
        # Defer heavy difficulty >= 4 derivations; favor easier/visual concepts first
        active_pool.sort(key=lambda pair: (pair[0].difficulty, pair[1].phase, -pair[1].priority_weight))

    blocks: list[StudyBlock] = []
    remaining = total_mins

    # 1. SM-2 Spaced Review slot (first 25 mins if due reviews exist or as warm-up recall)
    if due_reviews and remaining >= 25:
        rev_node = due_reviews[0]
        dur = min(25, remaining)
        end_t = _add_minutes(cursor_time, dur)
        blocks.append(
            StudyBlock(
                scheduled_date=target_date_str,
                start_time=cursor_time,
                end_time=end_t,
                duration_minutes=dur,
                block_type="spaced_review",
                concept_id=rev_node.id,
                title=f"SM-2 Spaced Recall & Active Quiz: {rev_node.title}",
                action_payload_json=json.dumps({
                    "href": f"/learn/{rev_node.id}?tab=checks",
                    "concept_id": rev_node.id,
                    "mode": "spaced_review",
                }),
                status="pending",
                energy_tag=energy_level,
            )
        )
        cursor_time = end_t
        remaining -= dur

    # 2. Remediation slot if any concept is flagged needs_remediation
    if remediation_nodes and remaining >= 35:
        rem_node = remediation_nodes[0]
        dur = min(40, remaining)
        end_t = _add_minutes(cursor_time, dur)
        blocks.append(
            StudyBlock(
                scheduled_date=target_date_str,
                start_time=cursor_time,
                end_time=end_t,
                duration_minutes=dur,
                block_type="remediation",
                concept_id=rem_node.id,
                title=f"Prerequisite Remediation Lab: {rem_node.title}",
                action_payload_json=json.dumps({
                    "href": f"/learn/{rem_node.id}?tab=derivation",
                    "concept_id": rem_node.id,
                    "mode": "remediation",
                }),
                status="pending",
                energy_tag=energy_level,
            )
        )
        cursor_time = end_t
        remaining -= dur

    # 3. Core First-Principles Theory + Interactive Lab block
    if active_pool and remaining >= 30:
        theory_node, _tr = active_pool[0]
        dur = min(60 if energy_level != "Low" else 45, remaining)
        end_t = _add_minutes(cursor_time, dur)
        blocks.append(
            StudyBlock(
                scheduled_date=target_date_str,
                start_time=cursor_time,
                end_time=end_t,
                duration_minutes=dur,
                block_type="theory",
                concept_id=theory_node.id,
                title=f"First-Principles Theory & Visual Lab: {theory_node.title}",
                action_payload_json=json.dumps({
                    "href": f"/learn/{theory_node.id}",
                    "concept_id": theory_node.id,
                    "mode": "theory",
                }),
                status="pending",
                energy_tag=energy_level,
            )
        )
        cursor_time = end_t
        remaining -= dur

    # 4. Unassisted DSA / Python Arena Drill
    if remaining >= 30:
        dsa_candidates = [c for c, t in active_pool if "dsa" in c.slug or "python" in c.slug]
        dsa_node = dsa_candidates[0] if dsa_candidates else (active_pool[0][0] if active_pool else None)
        dur = min(60 if remaining >= 90 else remaining, remaining)
        end_t = _add_minutes(cursor_time, dur)
        blocks.append(
            StudyBlock(
                scheduled_date=target_date_str,
                start_time=cursor_time,
                end_time=end_t,
                duration_minutes=dur,
                block_type="coding_dsa",
                concept_id=dsa_node.id if dsa_node else None,
                title="Unassisted Python / DSA Interview Arena Drill (Autocomplete OFF)",
                action_payload_json=json.dumps({
                    "href": "/arena?lang=python",
                    "language": "python",
                    "concept_id": dsa_node.id if dsa_node else None,
                }),
                status="pending",
                energy_tag=energy_level,
            )
        )
        cursor_time = end_t
        remaining -= dur

    # 5. SQL Fraud / Analytics Drill
    if remaining >= 25:
        sql_candidates = [c for c, t in active_pool if "sql" in c.slug]
        sql_node = sql_candidates[0] if sql_candidates else None
        dur = min(45 if remaining >= 75 else remaining, remaining)
        end_t = _add_minutes(cursor_time, dur)
        blocks.append(
            StudyBlock(
                scheduled_date=target_date_str,
                start_time=cursor_time,
                end_time=end_t,
                duration_minutes=dur,
                block_type="sql_drill",
                concept_id=sql_node.id if sql_node else None,
                title="SQL Joins, CTEs & Fraud Window Query Drill",
                action_payload_json=json.dumps({
                    "href": "/arena?lang=sql",
                    "language": "sql",
                    "concept_id": sql_node.id if sql_node else None,
                }),
                status="pending",
                energy_tag=energy_level,
            )
        )
        cursor_time = end_t
        remaining -= dur

    # 6. Weekend / Extended Hours: Guided Portfolio Milestone, QML Viva Defense, & Feynman Check
    idx_extra = 0
    extra_Rotation = [
        ("portfolio", "Guided GitHub Portfolio Milestone Sprint (Project 1: Fraud Engine)", {"href": "/portfolio"}),
        ("thesis_defense", "MTech QML & SCES 2027 Viva Defense Grill", {"href": "/thesis"}),
        ("quiz_feynman", "Feynman Teach-Back & Derivation Check", {"href": f"/learn/{active_pool[min(1, len(active_pool)-1)][0].id}?tab=checks"} if active_pool else {"href": "/roadmap"}),
        ("exam_mock", "Timed Technical / Scientist Govt Exam Mock Sprint", {"href": "/exams"}),
    ]
    while remaining >= 25:
        b_type, b_title, payload = extra_Rotation[idx_extra % len(extra_Rotation)]
        dur = min(60, remaining)
        end_t = _add_minutes(cursor_time, dur)
        blocks.append(
            StudyBlock(
                scheduled_date=target_date_str,
                start_time=cursor_time,
                end_time=end_t,
                duration_minutes=dur,
                block_type=b_type,
                concept_id=active_pool[0][0].id if active_pool else None,
                title=b_title,
                action_payload_json=json.dumps(payload),
                status="pending",
                energy_tag=energy_level,
            )
        )
        cursor_time = end_t
        remaining -= dur
        idx_extra += 1

    for b in blocks:
        db.add(b)
    db.flush()
    return blocks


def seed_database(db: Session) -> dict[str, int]:
    """Idempotently seed learner profile, settings, 21-week curriculum, DAG, starter lessons, 24 Arena problems, 2 projects, and initial IST schedule."""
    # 1. Profile
    profile = db.scalar(select(UserProfile).limit(1))
    if not profile:
        profile = UserProfile(
            name="Surya Atrish",
            age=24,
            institution="NIT Uttarakhand",
            degree="MTech AI & ML",
            home_location="Delhi",
            preferred_locations_json=json.dumps(["Delhi NCR", "Bengaluru", "Remote (India)", "Relocate Abroad"]),
            thesis_title="Quantum Machine Learning (QML) for Anomaly Detection (QNN, QSVM, VQC, QRC)",
            publications_summary="1 research paper submitted to SCES 2027",
            graduation_date="2027-05-31",
            timezone="Asia/Kolkata",
            weekday_hours=3.0,
            weekend_hours=6.0,
            weekday_start_time="18:00",
            weekend_start_time="10:00",
            target_pay_min_lpa=6.0,
            communication_rating=4.0,
            target_tracks_json=json.dumps(TARGET_TRACKS_LIST),
            resume_text=DEFAULT_RESUME_TEXT.strip(),
        )
        db.add(profile)
        db.flush()

    # 2. App Settings defaults
    default_settings = {
        "reasoning_model": settings.gemini_reasoning_model,
        "fast_model": settings.gemini_fast_model,
        "enable_live_web_default": "true",
    }
    for k, v in default_settings.items():
        if not db.get(AppSetting, k):
            db.add(AppSetting(key=k, value=v))
    db.flush()

    # 3. Tracks
    track_map: dict[str, Track] = {t.slug: t for t in db.scalars(select(Track)).all()}
    for t_data in TRACKS_SEED:
        if t_data["slug"] not in track_map:
            tr = Track(**t_data)
            db.add(tr)
            db.flush()
            track_map[tr.slug] = tr

    # 4. Concept Nodes
    concept_map: dict[str, ConceptNode] = {c.slug: c for c in db.scalars(select(ConceptNode)).all()}
    today_ist = datetime.now(IST_ZONE).strftime("%Y-%m-%d")
    for tr_slug, c_slug, c_title, diff, mins, seed_m, is_crit in CONCEPTS_SEED:
        if c_slug not in concept_map:
            if seed_m >= 85.0:
                init_status = "mastered"
            elif seed_m >= 35.0:
                init_status = "in_progress"
            else:
                init_status = "available"
            # Schedule partial-familiarity nodes for immediate SM-2 review across upcoming days
            next_rev = today_ist if seed_m >= 35.0 else None
            node = ConceptNode(
                track_id=track_map[tr_slug].id,
                slug=c_slug,
                title=c_title,
                difficulty=diff,
                estimated_minutes=mins,
                mastery_score=seed_m,
                status=init_status,
                sm2_ease_factor=2.5,
                sm2_interval_days=1,
                sm2_repetitions=1 if seed_m >= 35.0 else 0,
                next_review_date=next_rev,
                is_critical_path=is_crit,
            )
            db.add(node)
            db.flush()
            concept_map[c_slug] = node

    # 5. Prerequisite DAG Edges
    for pre_slug, dep_slug, rel in EDGES_SEED:
        if pre_slug in concept_map and dep_slug in concept_map:
            add_edge_safe(db, concept_map[pre_slug].id, concept_map[dep_slug].id, rel)
    recompute_unlock_statuses(db)

    # 6. Pre-cache validated FirstPrinciplesLessonSchema artifacts for curated & Phase 1 starter nodes
    existing_lesson_cids = set(db.scalars(select(LessonArtifact.concept_id)).all())
    starter_slugs = set(CURATED_LESSONS.keys()) | {
        "python-internals-complexity",
        "sql-relational-joins",
        "sql-window-functions-fraud",
        "dsa-arrays-hashing",
        "dsa-two-pointers-sliding-window",
        "math-linear-algebra-svd",
        "stats-hypothesis-pvalues",
        "ml-linear-logistic-scratch",
        "qml-vqc-qnn-parameter-shift",
    }
    for slug in starter_slugs:
        node = concept_map.get(slug)
        if node and node.id not in existing_lesson_cids:
            tr = db.get(Track, node.track_id)
            prereq_titles = [
                concept_map[p].title for p, d, _ in EDGES_SEED if d == slug and p in concept_map
            ]
            lesson_obj = build_default_lesson_for_concept(
                slug=node.slug,
                title=node.title,
                track_title=tr.title if tr else "Core Track",
                prereq_titles=prereq_titles,
            )
            db.add(
                LessonArtifact(
                    concept_id=node.id,
                    version=1,
                    structured_json=lesson_obj.model_dump_json(),
                    web_citations_json="[]",
                )
            )
    db.flush()

    # 7. Arena Problems (24 pre-seeded Python + SQL problems)
    existing_probs = {p.slug for p in db.scalars(select(ArenaProblem)).all()}
    for p_data in ARENA_PROBLEMS_SEED:
        if p_data["slug"] not in existing_probs:
            c_node = concept_map.get(p_data.get("concept_slug", ""))
            db.add(
                ArenaProblem(
                    slug=p_data["slug"],
                    title=p_data["title"],
                    language=p_data["language"],
                    category=p_data["category"],
                    difficulty=p_data["difficulty"],
                    concept_id=c_node.id if c_node else None,
                    description_md=p_data["description_md"],
                    starter_code=p_data["starter_code"],
                    hints_json=json.dumps(p_data["hints"]),
                    test_spec_json=json.dumps(p_data["test_spec"]),
                    time_limit_minutes=p_data["time_limit_minutes"],
                )
            )
    db.flush()

    # 8. Guided Portfolio Projects & Milestones
    existing_projs = {p.slug for p in db.scalars(select(PortfolioProject)).all()}
    for proj in PORTFOLIO_PROJECTS_SEED:
        if proj["slug"] not in existing_projs:
            pp = PortfolioProject(
                slug=proj["slug"],
                title=proj["title"],
                repo_url="",
                phase=proj["phase"],
                tech_stack_json=json.dumps(proj["tech_stack"]),
                architecture_spec_md=proj["architecture_spec_md"],
                git_docker_checklist_json=json.dumps(proj["git_docker_checklist"]),
                status="in_progress" if proj["phase"] == 2 else "not_started",
            )
            db.add(pp)
            db.flush()
            for m_idx, m_title, m_spec, m_prompt in proj["milestones"]:
                db.add(
                    ProjectMilestone(
                        project_id=pp.id,
                        milestone_index=m_idx,
                        title=m_title,
                        deliverable_spec=m_spec,
                        verification_prompt=m_prompt,
                        verification_quiz_passed=False,
                        status="in_progress" if (proj["phase"] == 2 and m_idx == 1) else "pending",
                    )
                )
    db.flush()

    # 9. Seed baseline Thesis/Paper summary document for Viva Defense Simulator out of the box
    if not db.scalar(select(IngestedDocument).where(IngestedDocument.source_type == "thesis")):
        db.add(
            IngestedDocument(
                source_type="thesis",
                title="MTech Thesis & SCES 2027 Baseline Abstract (QNN, QSVM, VQC, Ancilla-Reset QRC)",
                raw_text=(
                    "M.Tech Thesis & SCES 2027 Research Baseline — Quantum Machine Learning for Anomaly & Degradation Detection.\n"
                    "Models covered: Variational Quantum Circuits (VQC) trained via pi/2 Parameter-Shift Rule, Fidelity Quantum Kernel "
                    "Support Vector Machines (QSVM / Projected Quantum Kernels), Quantum Neural Networks (QNN), and 5-qubit Sequential "
                    "Ancilla-Reset Quantum Reservoir Computing (1 Ancilla + 4 Bath qubits, 18 1-body/2-body Pauli expectations, Ridge readout, "
                    "Online Conformal & CUSUM calibration). Key defense topics: CPTP partial trace contraction, Echo State Property, "
                    "avoiding McClean Barren Plateaus, 10^4-shot NISQ sampling variance, and honest parity checks against solver-matched "
                    "classical controls (Z-score, RBF-SVM, Isolation Forest, Volterra/Poly-Ridge)."
                ),
                extracted_skills_json=json.dumps(["Hilbert Spaces", "Density Matrices & Partial Trace", "VQC & Parameter-Shift", "QSVM & Quantum Kernels", "Ancilla-Reset QRC", "Conformal Anomaly Calibration"]),
            )
        )

    # 10. Seed initial 7-day rolling IST study_blocks + baseline replan_log if none exist
    base_dt = datetime.now(IST_ZONE).date()
    for offset in range(7):
        d_str = (base_dt + timedelta(days=offset)).strftime("%Y-%m-%d")
        has_blocks = db.scalar(select(StudyBlock.id).where(StudyBlock.scheduled_date == d_str).limit(1))
        if not has_blocks:
            generate_study_blocks_for_date(db, d_str, profile)

    if not db.scalar(select(ReplanLog.id).limit(1)):
        db.add(
            ReplanLog(
                triggered_by="manual",
                summary_diff_text=(
                    "Initialized 21-Week May 2027 Critical-Path Plan (27 hrs/wk IST: 3h Mon–Fri @ 18:00, 6h Sat–Sun @ 10:00). "
                    "Prioritized Phase 1 Python/DSA/SQL/Stats rebuild + SM-2 review of partial-familiarity Linear Algebra & Python internals."
                ),
                changes_json=json.dumps([
                    {"action": "initialized_schedule", "detail": "Generated rolling 7-day IST blocks calibrated to 27h/wk budget."}
                ]),
                deadline_risk_level="on_track",
            )
        )

    db.commit()
    seed_career_and_exam_pipeline(db)

    return {
        "tracks": len(db.scalars(select(Track.id)).all()),
        "concepts": len(db.scalars(select(ConceptNode.id)).all()),
        "edges": len(db.scalars(select(ConceptEdge.id)).all()),
        "arena_problems": len(db.scalars(select(ArenaProblem.id)).all()),
        "portfolio_projects": len(db.scalars(select(PortfolioProject.id)).all()),
        "study_blocks": len(db.scalars(select(StudyBlock.id)).all()),
    }
