const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  showContextMenu: () => ipcRenderer.send('show-context-menu'),
  onInsertSnippet: (callback) => ipcRenderer.on('insert-code-snippet', (_event, value) => callback(value)),
  getPosts: () => ipcRenderer.invoke('get-posts'),
  getPostContent: (fileName) => ipcRenderer.invoke('get-post-content', fileName),
  savePostLocal: (post) => ipcRenderer.invoke('save-post-local', post),
  deletePostLocal: (fileName) => ipcRenderer.invoke('delete-post-local', fileName),
  publishChanges: () => ipcRenderer.invoke('publish-changes'),
  startPreview: () => ipcRenderer.invoke('start-preview'),
  stopPreview: () => ipcRenderer.invoke('stop-preview'),
  getHomepageConfig: () => ipcRenderer.invoke('get-homepage-config'),
  saveHomepageConfig: (config) => ipcRenderer.invoke('save-homepage-config', config),
});
