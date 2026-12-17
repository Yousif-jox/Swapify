/* Swapify - tiny fetch wrapper for the JSON API */
const API = {
  async req(method, path, body) {
    const options = { method, credentials: 'same-origin', headers: {} };
    if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    const res = await fetch(path, options);
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { raw: text }; }
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.code = data.code;
      err.data = data;
      throw err;
    }
    return data;
  },
  get(path) { return this.req('GET', path); },
  post(path, body) { return this.req('POST', path, body === undefined ? {} : body); },
  patch(path, body) { return this.req('PATCH', path, body); },
  put(path, body) { return this.req('PUT', path, body); },
  del(path, body) { return this.req('DELETE', path, body); },

  /** Trigger a browser download for CSV exports. */
  download(path) {
    const a = document.createElement('a');
    a.href = path;
    a.download = '';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
};
