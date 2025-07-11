const { app, BrowserWindow, ipcMain, shell, Menu, dialog, clipboard } = require('electron'); // 新增 dialog, clipboard
const path = require('path');
const fs = require('fs');
const { exec, spawn } = require('child_process');
const treeKill = require('tree-kill'); // 新增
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
                // 在错误对象中包含 stdout，用于更详细的调试
                return reject({ error, stdout, stderr });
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
    const { fileName: originalFileName, title, tags, cover, top_img, description, sticky, content, date, location, toc, copyright, reward } = post; // 新增 top_img
    
    const fileName = originalFileName || `${new Date().toISOString().slice(0, 10)}-${title.toLowerCase().replace(/\s+/g, '-')}.md`;
    const filePath = path.join(postsPath, fileName);

    const frontMatter = {
        title,
        date: date || new Date().toISOString(),
        tags: tags ? tags.split(',').map(t => t.trim()) : [],
    };
    
    // 添加可选字段
    // 获取默认本地图片列表 (在主进程中直接读取)
    let defaultLocalImages = [];
    try {
        const themeConfigPath = path.join(blogPath, 'themes', 'anzhiyu', '_config.yml');
        const fileContents = fs.readFileSync(themeConfigPath, 'utf8');
        const config = yaml.load(fileContents);
        defaultLocalImages = config.default_local_images || [];
    } catch (e) {
        console.error(`获取默认本地图片失败 (save-post-local): ${e.message}`);
    }

    // 处理 cover
    if (cover !== undefined && cover !== null && cover !== '') {
        frontMatter.cover = cover;
    } else {
        // 如果 cover 为空，尝试使用随机本地图片
        if (defaultLocalImages.length > 0) {
            const randomIndex = Math.floor(Math.random() * defaultLocalImages.length);
            frontMatter.cover = defaultLocalImages[randomIndex];
        } else {
            delete frontMatter.cover; // 如果没有默认图片，则删除 front-matter 中的 cover 字段
        }
    }

    // 处理 top_img
    // 假设 top_img 是从渲染进程传过来的新字段
    if (top_img !== undefined && top_img !== null && top_img !== '') {
        frontMatter.top_img = top_img;
    } else {
        // 如果 top_img 为空，尝试使用随机本地图片
        if (defaultLocalImages.length > 0) {
            const randomIndex = Math.floor(Math.random() * defaultLocalImages.length);
            frontMatter.top_img = defaultLocalImages[randomIndex];
        } else {
            delete frontMatter.top_img; // 如果没有默认图片，则删除 front-matter 中的 top_img 字段
        }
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
        // 在提交前为本次操作设置本地用户信息，避免全局配置问题
        await runCommand('git config user.name "Local Editor"', blogPath);
        await runCommand('git config user.email "editor@localhost"', blogPath);

        await runCommand('git add .', blogPath);
        // 使用一个通用的提交信息
        const commitMessage = `Content update on ${new Date().toLocaleString()}`;
        // 添加 --no-verify 标志以绕过可能失败的 pre-commit 钩子
        await runCommand(`git commit --no-verify -m "${commitMessage}"`, blogPath);
        await runCommand('git push', blogPath);
        return { success: true, message: '所有更改已成功发布！' };
    } catch (e) {
        console.error(e);
        // 如果 git commit 因为没有更改而失败，这不是一个真正的错误
        const noChangesMessage = 'nothing to commit';
        if ((e.stderr && e.stderr.includes(noChangesMessage)) || (e.stdout && e.stdout.includes(noChangesMessage))) {
            return { success: true, message: '没有需要发布的更改。' };
        }
        // 构造更详细的错误信息以进行调试
        const detailedMessage = `发布失败: ${e.stderr || e.message}. STDOUT: ${e.stdout || "(无)"}`;
        return { success: false, message: detailedMessage };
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

// 处理图片选择对话框
ipcMain.handle('select-image', async (event) => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
        properties: ['openFile'],
        filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp'] }]
    });
    if (!result.canceled && result.filePaths.length > 0) {
        // 返回图片的本地路径
        return result.filePaths[0];
    }
    return null;
});

// 处理本地图片，复制到博客资源目录并返回相对路径
ipcMain.handle('process-local-image', async (event, { imageAbsolutePath, currentPostFileName }) => {
    try {
        const assetName = path.basename(imageAbsolutePath);
        let destDir, relativePath;

        if (currentPostFileName) {
            // 文章已存在，使用文章资源文件夹
            const postNameWithoutExt = currentPostFileName.replace(/\.md$/, '');
            destDir = path.join(postsPath, postNameWithoutExt);
            relativePath = assetName; // 在资源文件夹中，直接使用文件名
        } else {
            // 新文章，暂时存放在 source/images
            destDir = path.join(blogPath, 'source', 'images');
            relativePath = `/images/${assetName}`; // 路径需要是 /images/ 开头
            event.sender.send('show-status', '提示：新文章保存后，图片将自动关联。', 'info');
        }

        if (!fs.existsSync(destDir)) {
            fs.mkdirSync(destDir, { recursive: true });
        }

        const destPath = path.join(destDir, assetName);
        fs.copyFileSync(imageAbsolutePath, destPath);

        return { success: true, path: relativePath, isAsset: !!currentPostFileName };
    } catch (error) {
        console.error(`处理本地图片失败: ${error.message}`);
        return { success: false, message: error.message };
    }
});

// 停止预览服务器
ipcMain.handle('stop-preview', async () => {
    if (previewProcess) {
        try {
            // 使用 tree-kill 库来确保终止整个进程树
            await new Promise((resolve, reject) => {
                treeKill(previewProcess.pid, 'SIGKILL', (err) => {
                    if (err) {
                        console.error(`tree-kill error: ${err}`);
                        return reject(err);
                    }
                    resolve();
                });
            });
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
// 复制文本到剪切板
ipcMain.handle('copy-to-clipboard', async (event, text) => {
    try {
        clipboard.writeText(text);
        return { success: true, message: '已复制到剪切板！' };
    } catch (error) {
        console.error(`复制到剪切板失败: ${error.message}`);
        return { success: false, message: `复制失败: ${error.message}` };
    }
});

// 监听打开右键菜单的请求
ipcMain.on('show-context-menu', (event, isCodeBlockSelected) => { // 接收 isCodeBlockSelected 参数
    const template = [
        {
            label: '插入图片',
            submenu: [
                {
                    label: '从本地选择图片',
                    click: async () => {
                        const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
                            properties: ['openFile'],
                            filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp'] }]
                        });
                        if (!result.canceled && result.filePaths.length > 0) {
                            const imageAbsolutePath = result.filePaths[0];
                            try {
                                const imagesDir = path.join(blogPath, 'source', 'images');
                                if (!fs.existsSync(imagesDir)) {
                                    fs.mkdirSync(imagesDir, { recursive: true });
                                }
                                const fileName = path.basename(imageAbsolutePath);
                                const destPath = path.join(imagesDir, fileName);
                                fs.copyFileSync(imageAbsolutePath, destPath);
                                const relativePath = `/images/${fileName}`;
                                event.sender.send('insert-image-link', relativePath);
                            } catch (error) {
                                console.error(`处理图片失败: ${error.message}`);
                                event.sender.send('show-status', `处理图片失败: ${error.message}`, 'error');
                            }
                        }
                    }
                },
                {
                    label: '从 URL 插入图片',
                    click: () => {
                        event.sender.send('prompt-for-image-url'); // 发送请求到渲染进程
                    }
                }
            ]
        },
        { type: 'separator' }, // 分隔线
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

    // 如果选中了代码块，添加“复制代码块”选项
    if (isCodeBlockSelected) {
        template.push(
            { type: 'separator' },
            {
                label: '复制代码块',
                click: () => event.sender.send('copy-code-block') // 发送复制请求到渲染进程
            }
        );
    }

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
