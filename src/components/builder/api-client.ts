"use client";

import type {
  CandidateListResponse,
  DraftEvaluationJson,
  ProblemDetails,
  ProductListResponse,
} from "@/lib/contracts";
import type { Jsonify } from "@/lib/contracts";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly problem?: ProblemDetails,
  ) {
    super(message);
  }
}

async function request<T>(input: string, init: RequestInit): Promise<T> {
  const response = await fetch(input, {
    ...init,
    headers: { accept: "application/json", ...init.headers },
  });
  if (!response.ok) {
    let problem: ProblemDetails | undefined;
    try {
      problem = (await response.json()) as ProblemDetails;
    } catch {
      problem = undefined;
    }
    const message =
      response.status === 429
        ? "You're making changes very quickly. Please wait a moment."
        : (problem?.title ?? `Request failed (${response.status})`);
    throw new ApiError(message, response.status, problem);
  }
  return (await response.json()) as T;
}

export function evaluateBuildRequest(
  body: { items: { category: string; productId: string; quantity: number }[]; currency?: string },
  signal: AbortSignal,
): Promise<DraftEvaluationJson> {
  return request<DraftEvaluationJson>("/api/v1/builds/evaluate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
}

export interface CandidatesBody {
  readonly items: readonly { category: string; productId: string; quantity: number }[];
  readonly category: string;
  readonly replaceIndex?: number;
  readonly q?: string;
  readonly sort?: string;
  readonly quality?: string;
  readonly filters: readonly (readonly [string, string])[];
  readonly onlyCompatible: boolean;
  readonly page: number;
  readonly pageSize: number;
  readonly currency?: string;
}

export function searchCandidates(
  body: CandidatesBody,
  signal: AbortSignal,
): Promise<Jsonify<CandidateListResponse>> {
  return request<Jsonify<CandidateListResponse>>("/api/v1/builds/candidates", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
}

export function searchProducts(
  params: URLSearchParams,
  signal: AbortSignal,
): Promise<Jsonify<ProductListResponse>> {
  return request<Jsonify<ProductListResponse>>(`/api/v1/products?${params.toString()}`, {
    method: "GET",
    signal,
  });
}
