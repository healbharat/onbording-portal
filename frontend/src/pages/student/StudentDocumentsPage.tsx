import * as React from 'react';
import type { CandidateDocumentRecord, DocumentRequirementRecord } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Download, FileCheck, Upload } from 'lucide-react';
import { StepLockGuard } from '@/components/student/StepLockGuard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useAuth } from '@/context/AuthContext';
import { useStorageStatus } from '@/hooks/useStorageStatus';
import { API_BASE_URL, apiRequest, fetchAuthorizedBlob } from '@/lib/api';
import { auth } from '@/lib/firebase';
import { prepareDocumentFileForUpload } from '@/lib/imageCompression';
import { formatDateTime } from '@/lib/utils';

interface StudentDocItem {
  requirement: DocumentRequirementRecord;
  document: CandidateDocumentRecord | null;
}

export function StudentDocumentsPage() {
  return (
    <StepLockGuard step="DP04">
      <StudentDocumentsContent />
    </StepLockGuard>
  );
}

function StudentDocumentsContent() {
  useAuth();
  const queryClient = useQueryClient();
  const [uploadingReqId, setUploadingReqId] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const { data: storageStatus } = useStorageStatus();
  const uploadsEnabled = storageStatus ? storageStatus.uploadsEnabled : true;

  const { data: items, isLoading } = useQuery({
    queryKey: ['student-documents'],
    queryFn: async () => (await apiRequest<StudentDocItem[]>('/student/documents')).data,
  });

  const handleUpload = async (requirement: DocumentRequirementRecord, rawFile: File) => {
    setUploadingReqId(requirement.id);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const prepared = await prepareDocumentFileForUpload(
        rawFile,
        requirement.acceptedMimeTypes,
        requirement.maxFileSizeBytes
      );

      const token = await auth.currentUser?.getIdToken();
      const formData = new FormData();
      formData.append('file', prepared.file);

      const resp = await fetch(`${API_BASE_URL}/student/documents/${requirement.id}/upload`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      const json = await resp.json();
      if (!resp.ok || !json.success) {
        throw new Error(json.error?.message || 'Upload failed');
      }

      const sizeMsg = prepared.compressed
        ? ` (auto-compressed from ${Math.round(prepared.originalBytes / 1024)} KB to ${Math.round(prepared.finalBytes / 1024)} KB)`
        : ` (${Math.round(prepared.finalBytes / 1024)} KB)`;
      setFeedback(`Uploaded ${prepared.file.name}${sizeMsg} successfully.`);
      await queryClient.invalidateQueries({ queryKey: ['student-documents'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingReqId(null);
    }
  };

  const handleSubmitDp04 = async () => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      await apiRequest('/student/documents/submit-dp04', { method: 'POST' });
      setFeedback('All mandatory documents submitted for HR verification (DP05).');
      await queryClient.invalidateQueries({ queryKey: ['student-onboarding'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cannot submit documents yet');
    }
  };

  const downloadOwn = async (docId: string) => {
    const { url } = await fetchAuthorizedBlob(`/student/documents/${docId}/download`);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  if (isLoading) return <Skeleton className="h-96 w-full" />;

  const allMandatoryUploaded =
    items &&
    items
      .filter((i) => i.requirement.isMandatory)
      .every(
        (i) =>
          i.document &&
          !['NOT_UPLOADED', 'SCAN_FAILED', 'REJECTED', 'REUPLOAD_REQUIRED'].includes(
            i.document.status
          )
      );

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Documents (DP04)"
        description="Upload your 2 required documents (Passport Photo and Identity Proof) as JPG/JPEG images (max 50 KB each; large images are automatically compressed)."
        actions={
          <Button
            variant="secondary"
            size="sm"
            disabled={!allMandatoryUploaded}
            onClick={() => void handleSubmitDp04()}
          >
            <CheckCircle2 className="h-4 w-4" />
            Submit Documents for Verification
          </Button>
        }
      />

      {!uploadsEnabled && (
        <div className="rounded border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          <p className="font-semibold">File Storage Not Configured (Firebase Spark Free Plan Mode)</p>
          <p className="mt-0.5">{storageStatus?.message}</p>
        </div>
      )}

      {feedback && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#16A34A]">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#DC2626]">
          {errorMsg}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {items?.map(({ requirement, document }) => {
          const isVerified = document?.status === 'VERIFIED';
          const isUploading = uploadingReqId === requirement.id;

          return (
            <Card key={requirement.id}>
              <CardHeader className="flex flex-row items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileCheck className="h-4 w-4 text-[#2563EB]" />
                  <CardTitle>{requirement.title}</CardTitle>
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge variant={requirement.isMandatory ? 'info' : 'default'}>
                    {requirement.isMandatory ? 'Mandatory' : 'Optional'}
                  </Badge>
                  {document && <StatusBadge status={document.status} />}
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <p className="text-[#64748B]">{requirement.description}</p>
                <p className="text-[11px] text-slate-500">{requirement.instructions}</p>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <Badge variant="default">
                    {requirement.acceptedMimeTypes.includes('application/pdf')
                      ? 'JPG / JPEG / PDF'
                      : 'JPG / JPEG only'}
                  </Badge>
                  <Badge variant="default">
                    Max {Math.round((requirement.maxFileSizeBytes || 51200) / 1024)} KB
                  </Badge>
                </div>

                {document?.rejectionReason && (
                  <div className="flex items-start gap-2 rounded border border-red-200 bg-red-50 p-2.5 text-[#DC2626]">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>Correction Required: {document.rejectionReason}</span>
                  </div>
                )}

                {document?.latestFileName && (
                  <div className="flex items-center justify-between rounded border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                    <div>
                      <p className="font-medium text-[#0F172A]">
                        {document.latestFileName} (v{document.currentVersion})
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        Uploaded {formatDateTime(document.uploadedAt)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void downloadOwn(document.id)}
                    >
                      <Download className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}

                {!isVerified && (
                  <label
                    className={`flex items-center justify-center gap-2 rounded-md border border-dashed px-4 py-3 font-medium ${
                      uploadsEnabled
                        ? 'cursor-pointer border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-slate-50'
                        : 'cursor-not-allowed border-slate-200 bg-slate-50 text-[#64748B]'
                    }`}
                  >
                    <Upload className={`h-4 w-4 ${uploadsEnabled ? 'text-[#2563EB]' : 'text-[#94A3B8]'}`} />
                    <span>
                      {!uploadsEnabled
                        ? 'File Upload Disabled (Configure External Storage)'
                        : isUploading
                        ? 'Uploading & Scanning...'
                        : document
                        ? 'Upload New Version'
                        : 'Select File to Upload'}
                    </span>
                    <input
                      type="file"
                      accept={
                        requirement.acceptedMimeTypes.includes('application/pdf')
                          ? '.jpg,.jpeg,.pdf,image/jpeg,application/pdf'
                          : '.jpg,.jpeg,image/jpeg'
                      }
                      className="hidden"
                      disabled={!uploadsEnabled || isUploading}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void handleUpload(requirement, f);
                      }}
                    />
                  </label>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
