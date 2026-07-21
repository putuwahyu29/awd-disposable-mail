export interface PaginationParams {
  page: number; // default 1
  perPage: number; // default 20, max 100
}

export interface PaginatedResult<T> {
  data: T[];
  pagination: {
    page: number;
    perPage: number;
    total: number;
    totalPages: number;
  };
}

export interface ApiResponse<T = unknown> {
  status: 'success' | 'error';
  data?: T;
  error?: {
    code: string;
    message: string;
    fields?: Record<string, string>;
  };
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}
