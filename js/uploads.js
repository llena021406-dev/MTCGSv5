'use strict';

// File store: uploads live in MySQL (app_files)
const UPLOAD_TYPES = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
  'application/pdf': ['pdf'],
};
const UPLOAD_MAX = 5 * 1024 * 1024;
const FILES = {
  async put({ blob, ...meta }) {
    const data = await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result).split(',')[1]);
      r.onerror = () => rej(r.error);
      r.readAsDataURL(blob);
    });
    const r = await fetch('/api/files/' + meta.id, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ meta, data }),
    });
    if (!r.ok) throw new Error('The file could not be saved to the database.');
  },
  async get(id) {
    const r = await fetch('/api/files/' + encodeURIComponent(id));
    if (r.status === 404) return null;
    if (!r.ok) throw new Error('The file could not be read from the database.');
    const { meta, data } = await r.json();
    return { ...meta, blob: new Blob([b64d(data)], { type: meta.type }) };
  },
  async del(id) {
    await fetch('/api/files/' + encodeURIComponent(id), { method: 'DELETE' });
  },
};
// Checks size, extension, declared type AND the file's first bytes, so a renamed .html or .exe is refused
async function validateUpload(file) {
  if (!file) throw new Error('Choose a file first.');
  if (file.size > UPLOAD_MAX)
    throw new Error(`“${file.name}” is ${(file.size / 1048576).toFixed(1)} MB. The limit is 5 MB.`);
  if (!file.size) throw new Error(`“${file.name}” is empty.`);
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const type = Object.keys(UPLOAD_TYPES).find((t) => UPLOAD_TYPES[t].includes(ext));
  if (!type) throw new Error('Only JPG, PNG, WEBP images or PDF files can be uploaded.');
  if (file.type && file.type !== type && !(type === 'image/jpeg' && file.type === 'image/jpg'))
    throw new Error(`“${file.name}” does not match its file type.`);
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const s = String.fromCharCode(...head);
  const ok = {
    'image/jpeg': head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff,
    'image/png': head[0] === 0x89 && s.slice(1, 4) === 'PNG',
    'image/webp': s.slice(0, 4) === 'RIFF' && s.slice(8, 12) === 'WEBP',
    'application/pdf': s.slice(0, 4) === '%PDF',
  }[type];
  if (!ok) throw new Error(`“${file.name}” is not a valid ${ext.toUpperCase()} file.`);
  return type;
}
async function storeUpload(file, meta) {
  const type = await validateUpload(file);
  const id = 'f' + Date.now().toString(36) + SEC.rnd(1e9).toString(36);
  await FILES.put({
    id,
    name: file.name,
    type,
    size: file.size,
    blob: file,
    uploadedAt: new Date().toISOString(),
    by: currentUser() ? `${currentUser().fname} ${currentUser().lname}` : '',
    ...meta,
  });
  return {
    id,
    name: file.name,
    type,
    size: file.size,
    uploadedAt: new Date().toISOString(),
    by: currentUser() ? `${currentUser().fname} ${currentUser().lname}` : '',
  };
}
async function openStoredFile(id, download) {
  try {
    const rec = await FILES.get(id);
    if (!rec) throw new Error('This file could not be found. It may have been deleted.');
    const url = URL.createObjectURL(rec.blob);
    if (download) {
      const a = document.createElement('a');
      a.href = url;
      a.download = rec.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      return;
    }
    openView(
      rec.name,
      rec.type === 'application/pdf'
        ? `<iframe class="file-frame" src="${url}" title="${esc(rec.name)}"></iframe>`
        : `<img class="file-img" src="${url}" alt="Uploaded file ${esc(rec.name)}">`,
      { noPrint: true },
    );
  } catch (e) {
    toast(e.message, 'error');
  }
}
