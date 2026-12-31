import type { Checkpoint, DatasetInfo, Health, Job, Preset, Run } from "./types";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { detail?: string } | null;
    throw new Error(body?.detail ?? `Request gagal (${response.status}).`);
  }
  return response.json() as Promise<T>;
}

export const api = {
  health: () => request<Health>("/api/health"),
  dataset: () => request<DatasetInfo>("/api/dataset"),
  presets: () => request<Preset[]>("/api/presets"),
  checkpoints: () => request<Checkpoint[]>("/api/checkpoints"),
  runs: () => request<Run[]>("/api/runs"),
  run: (id: string) => request<Run>(`/api/runs/${id}`),
  start: (job: Job, checkpoint_path?: string) =>
    request<Run>("/api/runs", {
      method: "POST",
      body: JSON.stringify({ job, preset: "tox21_low_hw", checkpoint_path }),
    }),
  cancel: (id: string) => request<Run>(`/api/runs/${id}/cancel`, { method: "POST" }),
};
