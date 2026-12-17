export const hosted = false;
export const preview = (doc, page, workspace) =>
  `/api/documents/${doc.id}/preview?workspace=${workspace}&page=${page}`;
export const csv = (params) => '/api/reports.csv?' + new URLSearchParams(params);

export async function api(path, params = {}, method = 'GET', body) {
  const form = body instanceof FormData;
  const response = await fetch('/api/' + path + '?' + new URLSearchParams(params), {
    method,
    headers: form ? {} : { 'Content-Type': 'application/json' },
    body: form ? body : JSON.stringify(body),
  });
  if (response.status === 204) return;
  const result = await response.json();
  if (!response.ok) {
    const detail = result.detail;
    const message = Array.isArray(detail)
      ? detail.map((d) => d.loc.slice(2).join(' ') + ' ' + d.msg).join('. ')
      : detail?.message || detail;
    throw Object.assign(new Error(message || 'Request failed. Please try again.'), {
      existing: detail?.id,
    });
  }
  return result;
}
