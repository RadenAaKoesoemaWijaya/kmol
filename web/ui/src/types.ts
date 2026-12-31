export type Job = "train" | "eval" | "predict";
export type RunStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled" | "interrupted";

export interface Run {
  run_id: string;
  job: Job;
  preset: string;
  status: RunStatus;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  return_code: number | null;
  checkpoint_path: string | null;
  progress: { epoch: number; total_epochs: number };
}

export interface Checkpoint {
  path: string;
  name: string;
  modified_at: string;
}

export interface DatasetInfo {
  name: string;
  path: string;
  status: "ready" | "missing" | "invalid";
  sample_count: number | null;
  columns: string[];
  input_columns: string[];
  target_columns: string[];
  size_bytes: number | null;
  modified_at: string | null;
  error: string | null;
}

export interface Health {
  status: string;
  dataset_ready: boolean;
  mila: { available: boolean; target: string };
}

export interface Preset {
  id: string;
  name: string;
  description: string;
  epochs: number;
  dataset: string;
}
