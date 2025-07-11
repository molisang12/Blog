const { app, BrowserWindow, ipcMain, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { exec, spawn } = require('child_process');
const matter = require('gray-matter');
const yaml = require('js-yaml');
const portfinder = require('portfinder');

const blogPath = path.resolve(__dirname, '..');
let previewProcess = null;
const postsPath = path.join(blogPath, 'source', '_posts');

// --- Helper Functions ---
function runCommand(command, cwd) {
    return new Promise((resolve, reject) => {
        exec(command, { cwd }, (error, stdout, stderr) => {
            if (error) {
                console.error(`exec error: ${error.message}`);
                return reject({ error, stderr });
            }
            resolve(stdout);
        });
    });
}

// --- IPC Handlers ---

// 获取文章列表
ipcMain.handle('get-posts', async () => {
    try {
        const files = fs.readdirSync(postsPath).filter(file => file.endsWith('.md'));
        return files.map(file => {
            const filePath = path.join(postsPath, file);
            const content = fs.readFileSync(filePath, 'utf-8');
            const { data } = matter(content);
            return { fileName: file, title: data.title || file };
        }).reverse(); // 通常最新的在最前面
    } catch (error) {
        console.error(error);
        return [];
    }
});

// 获取单篇文章内容
ipcMain.handle('get-post-content', async (event, fileName) => {
    try {
        const filePath = path.join(postsPath, fileName);
        const fileContent = fs.readFileSync(filePath, 'utf-8');
        const { data, content } = matter(fileContent);
        return { success: true, data, content };
    } catch (error) {
        console.error(error);
        return { success: false, message: error.message };
    }
});

// 仅在本地保存（创建或更新）文章
ipcMain.handle('save-post-local', async (event, post) => {
    const { fileName: originalFileName, title, tags, cover, description, sticky, content, date, location, toc, copyright, reward } = post;
    
    const fileName = originalFileName || `${new Date().toISOString().slice(0, 10)}-${title.toLowerCase().replace(/\s+/g, '-')}.md`;
    const filePath = path.join(postsPath, fileName);

    const frontMatter = {
        title,
        date: date || new Date().toISOString(),
        tags: tags ? tags.split(',').map(t => t.trim()) : [],
    };
    
    // 添加可选字段
    if (cover) {
        frontMatter.cover = cover;
        frontMatter.top_img = cover;
    }
    if (description) frontMatter.description = description;
    if (sticky && !isNaN(parseInt(sticky, 10))) frontMatter.sticky = parseInt(sticky, 10);
    if (location) frontMatter.location = location;

    // 添加布尔值开关
    // 注意：我们只在值为 false 时显式添加它，因为主题的默认值通常是 true
    if (toc === false) frontMatter.toc = false;
    if (copyright === false) frontMatter.copyright = false;
    if (reward === false) frontMatter.reward = false;

    const fileContent = matter.stringify(content, frontMatter);

    try {
        fs.writeFileSync(filePath, fileContent);
        return { success: true, message: '文章已在本地保存！', newFileName: fileName };
    } catch (e) {
        console.error(e);
        return { success: false, message: `本地保存失败: ${e.message}` };
    }
});

// 仅在本地删除文章
ipcMain.handle('delete-post-local', async (event, fileName) => {
    if (!fileName) return { success: false, message: '文件名不能为空' };
    const filePath = path.join(postsPath, fileName);

    try {
        fs.unlinkSync(filePath);
        return { success: true, message: '文章已在本地删除！' };
    } catch (e) {
        console.error(e);
        return { success: false, message: `本地删除失败: ${e.message}` };
    }
});

// 发布所有本地更改
ipcMain.handle('publish-changes', async () => {
    try {
        await runCommand('git add .', blogPath);
        // 使用一个通用的提交信息
        const commitMessage = `Content update on ${new Date().toLocaleString()}`;
        await runCommand(`git commit -m "${commitMessage}"`, blogPath);
        await runCommand('git push', blogPath);
        return { success: true, message: '所有更改已成功发布！' };
    } catch (e) {
        console.error(e);
        // 如果 git commit 因为没有更改而失败，这不是一个真正的错误
        if (e.stderr && e.stderr.includes('nothing to commit')) {
            return { success: true, message: '没有需要发布的更改。' };
        }
        return { success: false, message: `发布失败: ${e.stderr || e.error || e.message}` };
    }
});

// 启动预览服务器
ipcMain.handle('start-preview', async () => {
    if (previewProcess) {
        return { success: false, message: '预览服务器已在运行中' };
    }

    try {
        await runCommand('npx hexo clean', blogPath);
        await runCommand('npx hexo generate', blogPath);
    } catch (e) {
        console.error(e);
        return { success: false, message: `生成预览文件失败: ${e.stderr || e.error || e.message}` };
    }

    return new Promise(async (resolve) => {
        try {
            const port = await portfinder.getPortPromise();
            previewProcess = spawn('npx', ['hexo', 'server', '-p', port], { cwd: blogPath, shell: true });

            previewProcess.stdout.on('data', (data) => {
                console.log(`stdout: ${data}`);
                if (data.toString().includes('Hexo is running at')) {
                    const url = `http://localhost:${port}/`;
                    shell.openExternal(url);
                    resolve({ success: true, message: `预览服务器已在端口 ${port} 启动` });
                }
            });

            previewProcess.stderr.on('data', (data) => {
                console.error(`stderr: ${data}`);
                // 如果启动时就出错，也应该 reject Promise
                // resolve({ success: false, message: `服务器启动失败: ${data}` });
            });

            previewProcess.on('close', (code) => {
                console.log(`Preview process exited with code ${code}`);
                previewProcess = null;
            });

        } catch (error) {
            console.error(error);
            resolve({ success: false, message: error.message });
        }
    });
});

// 停止预览服务器
ipcMain.handle('stop-preview', async () => {
    if (previewProcess) {
        try {
            // 在 Windows 上，需要用 taskkill 来终止整个进程树
            if (process.platform === "win32") {
                await runCommand(`taskkill /PID ${previewProcess.pid} /T /F`, blogPath);
            } else {
                previewProcess.kill();
            }
            previewProcess = null;
            return { success: true, message: '预览服务器已停止' };
        } catch (error) {
            console.error(error);
            return { success: false, message: error.message };
        }
    }
    return { success: true, message: '预览服务器未在运行' };
});

// 监听打开右键菜单的请求
ipcMain.on('show-context-menu', (event) => {
    const template = [
        {
            label: '插入代码块',
            submenu: [
                { label: 'Python', click: () => event.sender.send('insert-code-snippet', 'python') },
                { label: 'JavaScript', click: () => event.sender.send('insert-code-snippet', 'javascript') },
                { label: 'HTML', click: () => event.sender.send('insert-code-snippet', 'html') },
                { label: 'CSS', click: () => event.sender.send('insert-code-snippet', 'css') },
            ]
        }
    ];
    const menu = Menu.buildFromTemplate(template);
    menu.popup(BrowserWindow.fromWebContents(event.sender));
});

// 获取主页配置
ipcMain.handle('get-homepage-config', async () => {
    try {
        const themeConfigPath = path.join(blogPath, 'themes', 'anzhiyu', '_config.yml');
        const fileContents = fs.readFileSync(themeConfigPath, 'utf8');
        const config = yaml.load(fileContents);
        return { success: true, config: config.home_top.category || [] };
    } catch (e) {
        console.error(e);
        return { success: false, message: e.message };
    }
});

// 保存主页配置
ipcMain.handle('save-homepage-config', async (event, newCategories) => {
    try {
        const themeConfigPath = path.join(blogPath, 'themes', 'anzhiyu', '_config.yml');
        const fileContents = fs.readFileSync(themeConfigPath, 'utf8');
        const config = yaml.load(fileContents);
        
        config.home_top.category = newCategories;
        
        const newFileContents = yaml.dump(config);
        fs.writeFileSync(themeConfigPath, newFileContents, 'utf8');
        
        return { success: true, message: '主页配置已保存！' };
    } catch (e) {
        console.error(e);
        return { success: false, message: e.message };
    }
});


// --- Window Management ---
function createWindow () {
  const mainWindow = new BrowserWindow({
    width: 1200, // 窗口加宽以容纳三栏
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js')
    }
  });

  mainWindow.loadFile('index.html');
  // mainWindow.webContents.openDevTools(); // 调试时可以取消注释
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
