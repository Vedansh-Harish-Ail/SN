const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api/v1";

export async function apiFetch(path, getToken, options = {}) {
  const token = await getToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });
  if (!response.ok) {
    let detail = "Request failed";
    try {
      const err = await response.json();
      detail = err.detail || detail;
    } catch {
      // ignore non-JSON errors
    }
    throw new Error(detail);
  }
  if (response.status === 204) return null;
  return response.json();
}

export async function uploadWithProgress(path, getToken, formData, onProgress) {
  const token = await getToken();
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE}${path}`);
    if (token) {
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const percent = Math.round((event.loaded / event.total) * 100);
        onProgress(percent);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          resolve(null);
        }
      } else {
        let detail = "Upload failed";
        try {
          const err = JSON.parse(xhr.responseText);
          detail = err.detail || detail;
        } catch {
          // ignore non-JSON errors
        }
        reject(new Error(detail));
      }
    };

    xhr.onerror = () => reject(new Error("Network error while uploading document."));
    xhr.send(formData);
  });
}
