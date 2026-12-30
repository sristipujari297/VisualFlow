import { supabase } from './supabase';

const DEFAULT_API_BASE_URL = 'http://localhost:5000';

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim();
  return configured ? configured.replace(/\/+$/, '') : DEFAULT_API_BASE_URL;
}

export async function convertPptxToPdf(
  file: File,
  signal?: AbortSignal
): Promise<File> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const accessToken = session?.access_token;

  if (!accessToken) {
    throw new Error('Please sign in to convert presentations.');
  }

  const formData = new FormData();
  formData.append('file', file);

  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}/api/documents/convert`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: formData,
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new Error(
      'Unable to reach the conversion server. Make sure the backend is running on localhost:5000.'
    );
  }

  if (!response.ok) {
    let serverMessage = '';
    try {
      const data = (await response.json()) as { error?: string };
      if (data?.error) serverMessage = data.error;
    } catch {
      // Ignore non-JSON error bodies
    }

    if (response.status === 413) {
      throw new Error(
        serverMessage || 'This presentation exceeds the maximum upload size limit.'
      );
    }
    if (response.status === 504) {
      throw new Error(
        serverMessage || 'Conversion timed out. Please try a smaller presentation.'
      );
    }
    throw new Error(
      serverMessage || `Conversion failed (HTTP ${response.status}).`
    );
  }

  const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
  if (!contentType.includes('application/pdf')) {
    throw new Error('The server returned an invalid response instead of a PDF.');
  }

  const pdfBlob = await response.blob();
  if (pdfBlob.size === 0) {
    throw new Error('The converted PDF was empty.');
  }

  const pdfName = file.name.replace(/\.pptx$/i, '.pdf');
  return new File([pdfBlob], pdfName, { type: 'application/pdf' });
}
