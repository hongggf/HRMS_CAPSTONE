import React, { useState, useEffect, useCallback } from 'react';
import { Modal, Button, Empty, message } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import { employeeApi } from '../../api/employee';
import { EmployeeDocument } from '../../types/employee';
import { normalizeApiError } from '../../api/client';

export interface PreviewDocumentState {
  name: string;
  url: string;
  mimeType: string;
}

/**
 * Shared hook for authenticated employee document preview and download.
 */
export const useDocumentViewer = (employeeId?: number | null) => {
  const [loadingDocId, setLoadingDocId] = useState<number | null>(null);
  const [previewDoc, setPreviewDoc] = useState<PreviewDocumentState | null>(null);

  useEffect(() => {
    return () => {
      if (previewDoc?.url) {
        URL.revokeObjectURL(previewDoc.url);
      }
    };
  }, [previewDoc]);

  const closePreview = useCallback(() => {
    setPreviewDoc((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  const viewDocument = useCallback(
    async (doc: EmployeeDocument) => {
      const targetEmpId = employeeId || doc.employeeId;
      if (!targetEmpId) return;
      try {
        setLoadingDocId(doc.id);
        const blob = await employeeApi.fetchDocumentBlob(targetEmpId, doc.id, false);
        const url = URL.createObjectURL(blob);
        setPreviewDoc({
          name: doc.fileName,
          url,
          mimeType: blob.type || '',
        });
      } catch (err: any) {
        message.error(normalizeApiError(err).message || 'Unable to load document');
      } finally {
        setLoadingDocId(null);
      }
    },
    [employeeId],
  );

  const downloadDocument = useCallback(
    async (doc: EmployeeDocument) => {
      const targetEmpId = employeeId || doc.employeeId;
      if (!targetEmpId) return;
      try {
        setLoadingDocId(doc.id);
        const blob = await employeeApi.fetchDocumentBlob(targetEmpId, doc.id, true);
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = doc.fileName || 'document';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (err: any) {
        message.error(normalizeApiError(err).message || 'Unable to download document');
      } finally {
        setLoadingDocId(null);
      }
    },
    [employeeId],
  );

  return {
    loadingDocId,
    previewDoc,
    closePreview,
    viewDocument,
    downloadDocument,
  };
};

interface DocumentPreviewModalProps {
  previewDoc: PreviewDocumentState | null;
  onClose: () => void;
}

/**
 * Modal for inline preview (image/PDF/text) and local download of employee documents.
 */
export const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({
  previewDoc,
  onClose,
}) => {
  return (
    <Modal
      title={previewDoc?.name || 'Document Preview'}
      open={!!previewDoc}
      onCancel={onClose}
      width={860}
      footer={[
        <Button
          key="open-tab"
          onClick={() => {
            if (previewDoc?.url) {
              window.open(previewDoc.url, '_blank', 'noopener,noreferrer');
            }
          }}
        >
          Open in New Tab
        </Button>,
        <Button
          key="download"
          type="primary"
          icon={<DownloadOutlined />}
          onClick={() => {
            if (!previewDoc) return;
            const link = document.createElement('a');
            link.href = previewDoc.url;
            link.download = previewDoc.name;
            document.body.appendChild(link);
            link.click();
            link.remove();
          }}
        >
          Download
        </Button>,
        <Button key="close" onClick={onClose}>
          Close
        </Button>,
      ]}
    >
      {previewDoc &&
        (previewDoc.mimeType.startsWith('image/') ? (
          <div style={{ textAlign: 'center' }}>
            <img
              src={previewDoc.url}
              alt={previewDoc.name}
              style={{ maxWidth: '100%', maxHeight: '70vh', objectFit: 'contain' }}
            />
          </div>
        ) : previewDoc.mimeType.includes('pdf') ||
          previewDoc.mimeType.startsWith('text/') ? (
          <iframe
            src={previewDoc.url}
            title={previewDoc.name}
            style={{ width: '100%', height: '70vh', border: 'none' }}
          />
        ) : (
          <Empty
            description={`Inline preview is unavailable for this file type (${previewDoc.mimeType || 'binary'}). Click Download to open it locally.`}
          />
        ))}
    </Modal>
  );
};
