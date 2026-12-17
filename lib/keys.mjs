/** Geçici depodaki (Netlify Blobs) anahtar adları. */
export const chunkKey = (uploadId, index) => `uploads/${uploadId}/chunk/${String(index).padStart(6, "0")}`;
export const chunkPrefix = (uploadId) => `uploads/${uploadId}/chunk/`;
export const uploadMetaKey = (uploadId) => `uploads/${uploadId}/meta`;
export const jobKey = (jobId) => `jobs/${jobId}`;
export const spillKey = (jobId, objectId) => `spill/${jobId}/${objectId}`;
export const spillPrefix = (jobId) => `spill/${jobId}/`;
