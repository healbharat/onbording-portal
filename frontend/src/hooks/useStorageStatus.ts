import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api';

export interface StorageStatusResponse {
  configured: boolean;
  provider: string;
  uploadsEnabled: boolean;
  message: string;
}

export function useStorageStatus() {
  return useQuery({
    queryKey: ['system-storage-status'],
    queryFn: async () => {
      const res = await apiRequest<StorageStatusResponse>('/system/storage-status');
      return res.data;
    },
    staleTime: 10 * 60 * 1000,
    retry: 0,
  });
}
