const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  showContextMenu: (isCodeBlockSelected) => ipcRenderer.send('show-context-menu', isCodeBlockSelected), // 传递参数
  onInsertSnippet: (callback) => ipcRenderer.on('insert-code-snippet', (_event, value) => callback(value)),
  onInsertImageLink: (callback) => ipcRenderer.on('insert-image-link', (_event, value) => callback(value)), // 新增
  onShowStatus: (callback) => ipcRenderer.on('show-status', (_event, message, type) => callback(message, type)), // 新增
  onCopyCodeBlock: (callback) => ipcRenderer.on('copy-code-block', (_event) => callback()), // 新增
  onPromptForImageUrl: (callback) => ipcRenderer.on('prompt-for-image-url', (_event) => callback()), // 新增
  copyToClipboard: (text) => ipcRenderer.invoke('copy-to-clipboard', text), // 新增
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
