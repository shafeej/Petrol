import type { DriveBackupFile } from '../types';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

export class DriveAuthError extends Error {
  constructor(message = 'Your Google Drive session expired. Please reconnect.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

async function handleDriveResponse(res: Response): Promise<Response> {
  if (res.status === 401 || res.status === 403) {
    throw new DriveAuthError();
  }
  if (!res.ok) {
    let detail = `Google Drive request failed (${res.status}).`;
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      if (json.error?.message) detail = json.error.message;
    } catch {
      // ignore parse failure
    }
    throw new Error(detail);
  }
  return res;
}

export async function listDriveBackups(accessToken: string): Promise<DriveBackupFile[]> {
  const query = encodeURIComponent(
    "trashed = false and (mimeType = 'text/csv' or name contains '.csv')"
  );
  const fields = encodeURIComponent('files(id,name,modifiedTime,size,description)');
  const url = `${DRIVE_API}/files?q=${query}&orderBy=modifiedTime%20desc&pageSize=25&fields=${fields}`;

  const res = await handleDriveResponse(
    await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
  );

  const data = (await res.json()) as { files?: DriveBackupFile[] };
  return data.files ?? [];
}

function buildMultipartBody(
  metadata: Record<string, unknown>,
  csvContent: string,
  boundary: string
): string {
  return [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: text/csv; charset=UTF-8',
    '',
    csvContent,
    `--${boundary}--`,
  ].join('\r\n');
}

export async function createDriveBackup(
  accessToken: string,
  csvContent: string,
  fileName: string,
  description: string
): Promise<DriveBackupFile> {
  const boundary = 'routeledger_' + Math.random().toString(36).slice(2);
  const metadata = {
    name: fileName,
    mimeType: 'text/csv',
    description,
    appProperties: { app: 'RouteLedger' },
  };
  const body = buildMultipartBody(metadata, csvContent, boundary);

  const res = await handleDriveResponse(
    await fetch(
      `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,modifiedTime,size,description`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
      }
    )
  );

  return (await res.json()) as DriveBackupFile;
}

export async function updateDriveBackup(
  accessToken: string,
  fileId: string,
  csvContent: string,
  fileName: string,
  description: string
): Promise<DriveBackupFile> {
  const boundary = 'routeledger_' + Math.random().toString(36).slice(2);
  const metadata = {
    name: fileName,
    mimeType: 'text/csv',
    description,
  };
  const body = buildMultipartBody(metadata, csvContent, boundary);

  const res = await handleDriveResponse(
    await fetch(
      `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(fileId)}?uploadType=multipart&fields=id,name,modifiedTime,size,description`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
      }
    )
  );

  return (await res.json()) as DriveBackupFile;
}

export async function downloadDriveBackup(
  accessToken: string,
  fileId: string
): Promise<string> {
  const res = await handleDriveResponse(
    await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
  );
  return await res.text();
}

export async function deleteDriveBackup(
  accessToken: string,
  fileId: string
): Promise<void> {
  await handleDriveResponse(
    await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    })
  );
}
