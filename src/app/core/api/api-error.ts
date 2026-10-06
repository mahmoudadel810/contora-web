import { HttpErrorResponse } from '@angular/common/http';
import { RequestTimeoutError } from './api.service';

export interface ApiErrorDetail {
  path: string;
  message: string;
}

export interface ApiError {
  status: number;
  code: string;
  message: string;
  details: ApiErrorDetail[];
}

function isBackendBody(
  value: unknown,
): value is { code?: string; message?: string; details?: ApiErrorDetail[] } {
  return typeof value === 'object' && value !== null && 'message' in value;
}

function isApiError(value: unknown): value is ApiError {
  if (typeof value !== 'object' || value === null || value instanceof Error) return false;
  const v = value as Partial<ApiError>;
  return (
    typeof v.status === 'number' &&
    typeof v.code === 'string' &&
    typeof v.message === 'string' &&
    Array.isArray(v.details)
  );
}

export function toApiError(error: unknown): ApiError {
  if (isApiError(error)) return error;
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) {
      return { status: 0, code: 'NETWORK', message: 'Cannot reach the server', details: [] };
    }
    if (isBackendBody(error.error)) {
      const code = error.error.code ?? `HTTP_${error.status}`;
      return {
        status: error.status,
        code,
        message: typeof error.error.message === 'string' ? error.error.message : error.message,
        details: Array.isArray(error.error.details) ? error.error.details : [],
      };
    }
    return {
      status: error.status,
      code: `HTTP_${error.status}`,
      message: error.message,
      details: [],
    };
  }
  if (error instanceof RequestTimeoutError) {
    return {
      status: 0,
      code: 'TIMEOUT',
      message: 'The server took too long to respond',
      details: [],
    };
  }
  if (error instanceof Error) {
    return { status: 0, code: 'UNKNOWN', message: error.message, details: [] };
  }
  return { status: 0, code: 'UNKNOWN', message: 'Something went wrong', details: [] };
}

export function fieldErrors(error: ApiError): Map<string, string> {
  return new Map(error.details.map((detail) => [detail.path, detail.message]));
}
