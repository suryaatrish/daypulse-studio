import { apiFetch } from "@/lib/api";
import { db, type OfflineLessonRecord } from "./db";

export async function saveConceptOffline(conceptId: number): Promise<OfflineLessonRecord> {
  const [meta, lessonPayload] = await Promise.all([
    apiFetch<{ concept: { id: number; title: string; track_title: string } }>(
      `/api/curriculum/concepts/${conceptId}`
    ),
    apiFetch<Record<string, unknown>>(
      `/api/curriculum/concepts/${conceptId}/lesson?refresh=false&live_web=false`
    ),
  ]);

  const record: OfflineLessonRecord = {
    conceptId,
    title: meta.concept?.title || `Lesson ${conceptId}`,
    trackTitle: meta.concept?.track_title || "FirstPrinciples Studio",
    meta: meta as unknown as Record<string, unknown>,
    lessonPayload,
    savedAt: new Date().toISOString(),
  };
  await db.offlineLessons.put(record);
  return record;
}

export async function saveCourseOffline(
  conceptIds: number[],
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  let saved = 0;
  const total = conceptIds.length;
  for (const cid of conceptIds) {
    try {
      await saveConceptOffline(cid);
      saved += 1;
      onProgress?.(saved, total);
    } catch {
      // continue saving remaining lessons
    }
  }
  return saved;
}

export async function getOfflineConcept(conceptId: number): Promise<OfflineLessonRecord | undefined> {
  return db.offlineLessons.get(conceptId);
}

export async function listOfflineConcepts(): Promise<OfflineLessonRecord[]> {
  const all = await db.offlineLessons.toArray();
  return all.sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
}

export async function removeOfflineConcept(conceptId: number): Promise<void> {
  await db.offlineLessons.delete(conceptId);
}
