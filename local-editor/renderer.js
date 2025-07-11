document.addEventListener('DOMContentLoaded', () => {
    // DOM Elements
    const postList = document.getElementById('post-list');
    const titleInput = document.getElementById('title');
    const contentInput = document.getElementById('content');
    const tagsInput = document.getElementById('tags');
    const coverInput = document.getElementById('cover');
    const topImgInput = document.getElementById('top-img'); // 新增
    const selectCoverBtn = document.getElementById('select-cover-btn'); // 新增
    const selectTopImgBtn = document.getElementById('select-top-img-btn'); // 新增
    const descriptionInput = document.getElementById('description');
    const stickyInput = document.getElementById('sticky');
    const dateInput = document.getElementById('date');
    const locationInput = document.getElementById('location');
    const tocCheckbox = document.getElementById('enable-toc');
    const copyrightCheckbox = document.getElementById('enable-copyright');
    const rewardCheckbox = document.getElementById('enable-reward');
    const newPostBtn = document.getElementById('new-post-btn');
    const saveLocalBtn = document.getElementById('save-local-btn');
    const deleteLocalBtn = document.getElementById('delete-local-btn');
    const previewBtn = document.getElementById('preview-btn');
    const stopPreviewBtn = document.getElementById('stop-preview-btn');
    const publishBtn = document.getElementById('publish-btn');
    const statusBar = document.getElementById('status-bar');
    
    // Homepage Modal Elements
    const homepageModal = document.getElementById('homepage-modal');
    const manageHomepageBtn = document.getElementById('manage-homepage-btn');
    const closeHomepageModalBtn = document.getElementById('close-homepage-modal-btn');
    const categoryEditorContainer = document.getElementById('category-editor-container');
    const addCategoryRowBtn = document.getElementById('add-category-row-btn');
    const saveHomepageBtn = document.getElementById('save-homepage-btn');

    // Image URL Modal Elements
    const imageUrlModal = document.getElementById('image-url-modal');
    const imageUrlInput = document.getElementById('image-url-input');
    const submitImageUrlBtn = document.getElementById('submit-image-url-btn');
    const cancelImageUrlBtn = document.getElementById('cancel-image-url-btn');

    // --- Sanity Checks ---
    if (!imageUrlModal || !imageUrlInput || !submitImageUrlBtn || !cancelImageUrlBtn) {
        console.error('Modal elements not found!');
        updateStatus('UI Error: Could not find image URL modal components.', 'error');
    }


    // App State
    let currentPostFileName = null;

    // --- Functions ---

    // 更新状态栏
    function updateStatus(message, type = 'info') {
        statusBar.textContent = message;
        switch (type) {
            case 'success':
                statusBar.style.backgroundColor = '#28a745';
                break;
            case 'error':
                statusBar.style.backgroundColor = '#dc3545';
                break;
            case 'loading':
                statusBar.style.backgroundColor = '#ffc107';
                break;
            default:
                statusBar.style.backgroundColor = '#333';
        }
    }

    // 清空编辑器
    function clearEditor() {
        currentPostFileName = null;
        titleInput.value = '';
        contentInput.value = '';
        tagsInput.value = '';
        coverInput.value = '';
        topImgInput.value = ''; // 新增
        descriptionInput.value = '';
        stickyInput.value = '';
        dateInput.value = '';
        locationInput.value = '';
        tocCheckbox.checked = true; // 默认为 true
        copyrightCheckbox.checked = true; // 默认为 true
        rewardCheckbox.checked = true; // 默认为 true
        
        // 移除列表中所有 'active' 状态
        document.querySelectorAll('#post-list li').forEach(item => item.classList.remove('active'));
        updateStatus('准备新建文章');
    }

    // 加载并渲染文章列表
    async function loadPosts() {
        updateStatus('正在加载文章列表...', 'loading');
        const posts = await window.electronAPI.getPosts();
        postList.innerHTML = '';
        posts.forEach(post => {
            const li = document.createElement('li');
            li.textContent = post.title;
            li.dataset.fileName = post.fileName;
            if (post.fileName === currentPostFileName) {
                li.classList.add('active');
            }
            postList.appendChild(li);
        });
        updateStatus('文章列表已加载');
    }

    // 加载指定文章的内容
    async function loadPostContent(fileName) {
        updateStatus(`正在加载: ${fileName}...`, 'loading');
        const result = await window.electronAPI.getPostContent(fileName);
        if (result.success) {
            const { data, content } = result;
            titleInput.value = data.title || '';
            contentInput.value = content || '';
            tagsInput.value = (data.tags || []).join(', ');
            coverInput.value = data.cover || '';
            topImgInput.value = data.top_img || ''; // 新增
            descriptionInput.value = data.description || '';
            stickyInput.value = data.sticky || '';
            dateInput.value = data.date ? new Date(data.date).toISOString().slice(0, 19).replace('T', ' ') : '';
            locationInput.value = data.location || '';
            
            // 主题的默认行为是显示这些，所以只有当 front-matter 中明确为 false 时才取消勾选
            tocCheckbox.checked = data.toc !== false;
            copyrightCheckbox.checked = data.copyright !== false;
            rewardCheckbox.checked = data.reward !== false;

            currentPostFileName = fileName;
            
            // 更新列表中的 active 状态
            document.querySelectorAll('#post-list li').forEach(item => {
                item.classList.toggle('active', item.dataset.fileName === fileName);
            });
            updateStatus(`已加载: ${fileName}`);
        } else {
            updateStatus(`加载失败: ${result.message}`, 'error');
        }
    }

    // --- Homepage Modal Functions ---

    function createCategoryRow(category = { name: '', path: '', shadow: '', class: '', icon: '' }) {
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.gap = '10px';
        row.style.marginBottom = '10px';
        row.innerHTML = `
            <input type="text" placeholder="栏目名" value="${category.name}" data-key="name" style="flex: 2;">
            <input type="text" placeholder="路径" value="${category.path}" data-key="path" style="flex: 3;">
            <input type="text" placeholder="阴影" value="${category.shadow}" data-key="shadow" style="flex: 2;">
            <input type="text" placeholder="Class" value="${category.class}" data-key="class" style="flex: 1;">
            <input type="text" placeholder="图标" value="${category.icon}" data-key="icon" style="flex: 2;">
            <button class="delete-row-btn" style="padding: 5px 10px; background-color: #dc3545;">删除</button>
        `;
        row.querySelector('.delete-row-btn').addEventListener('click', () => row.remove());
        return row;
    }

    async function openHomepageModal() {
        const result = await window.electronAPI.getHomepageConfig();
        if (result.success) {
            categoryEditorContainer.innerHTML = '';
            result.config.forEach(cat => {
                categoryEditorContainer.appendChild(createCategoryRow(cat));
            });
            homepageModal.style.display = 'block';
        } else {
            updateStatus(`无法加载主页配置: ${result.message}`, 'error');
        }
    }

    function closeHomepageModal() {
        homepageModal.style.display = 'none';
    }

    async function saveHomepageConfig() {
        const rows = categoryEditorContainer.querySelectorAll('div');
        const newConfig = Array.from(rows).map(row => {
            const newCategory = {};
            row.querySelectorAll('input').forEach(input => {
                newCategory[input.dataset.key] = input.value;
            });
            return newCategory;
        });

        const result = await window.electronAPI.saveHomepageConfig(newConfig);
        if (result.success) {
            updateStatus('主页配置已保存！', 'success');
            closeHomepageModal();
        } else {
            updateStatus(`保存失败: ${result.message}`, 'error');
        }
    }


    // --- Event Listeners ---

    // 右键菜单
    contentInput.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        // 获取当前光标位置或选中区域
        const start = contentInput.selectionStart;
        const end = contentInput.selectionEnd;
        const selectedText = contentInput.value.substring(start, end);

        // 判断是否选中了代码块（简易判断，可以更精确）
        const isCodeBlockSelected = selectedText.includes('```'); 

        window.electronAPI.showContextMenu(isCodeBlockSelected); // 传递是否选中代码块的状态
    });

    // 监听从主进程发来的代码片段插入事件
    window.electronAPI.onInsertSnippet((language) => {
        const snippet = `\`\`\`${language}\n\n\`\`\``;
        
        // 在光标处插入代码片段
        const start = contentInput.selectionStart;
        const end = contentInput.selectionEnd;
        const text = contentInput.value;
        contentInput.value = text.substring(0, start) + snippet + text.substring(end);
        
        // 将光标移动到代码块中间
        contentInput.focus();
        contentInput.selectionStart = contentInput.selectionEnd = start + language.length + 4;
    });

    // 监听从主进程发来的复制代码块请求
    window.electronAPI.onCopyCodeBlock(() => {
        const selection = contentInput.value.substring(contentInput.selectionStart, contentInput.selectionEnd);
        if (selection) {
            // 检查选中的文本是否包含代码块标记，或者尝试更智能地提取代码
            const codeMatch = selection.match(/```(?:\w+)?\n([\s\S]*?)\n```/);
            let codeToCopy = selection;
            if (codeMatch && codeMatch[1]) {
                codeToCopy = codeMatch[1]; // 提取代码块内部内容
            }
            
            window.electronAPI.copyToClipboard(codeToCopy)
                .then(result => {
                    if (result.success) {
                        updateStatus(result.message, 'success');
                    } else {
                        updateStatus(result.message, 'error');
                    }
                });
        } else {
            updateStatus('请选择要复制的代码块', 'info');
        }
    });

    // 监听从主进程发来的图片链接插入事件
    window.electronAPI.onInsertImageLink((imageLink) => {
        const markdownImage = `![](${imageLink})`;
        
        // 在光标处插入图片链接
        const start = contentInput.selectionStart;
        const end = contentInput.selectionEnd;
        const text = contentInput.value;
        contentInput.value = text.substring(0, start) + markdownImage + text.substring(end);
        
        // 将光标移动到图片链接之后
        contentInput.focus();
        contentInput.selectionStart = contentInput.selectionEnd = start + markdownImage.length;
    });

    // 监听从主进程发来的状态更新事件
    window.electronAPI.onShowStatus((message, type) => {
        updateStatus(message, type);
    });

    // 监听从主进程发来的 URL 输入请求
    window.electronAPI.onPromptForImageUrl(() => {
        updateStatus('打开 URL 输入框...', 'info');
        if (imageUrlModal) {
            imageUrlModal.style.display = 'block';
            imageUrlInput.focus();
        } else {
            updateStatus('UI Error: image-url-modal not found!', 'error');
        }
    });

    // 关闭图片 URL 模态框
    function closeImageUrlModal() {
        imageUrlModal.style.display = 'none';
        imageUrlInput.value = '';
    }

    // 提交图片 URL
    submitImageUrlBtn.addEventListener('click', () => {
        let url = imageUrlInput.value.trim();
        if (url) {
            const proxyDomain = 'https://pic.lijirou12.dpdns.org/';
            if (url.startsWith(proxyDomain)) {
                url = url.replace(proxyDomain, '/proxy/');
            }

            // 直接生成带有 nolazyload 类的 HTML img 标签
            const imageHtml = `<img src="${url}" class="nolazyload">`;
            
            // 在光标处插入 HTML
            const start = contentInput.selectionStart;
            const end = contentInput.selectionEnd;
            const text = contentInput.value;
            contentInput.value = text.substring(0, start) + imageHtml + text.substring(end);
            
            contentInput.focus();
            contentInput.selectionStart = contentInput.selectionEnd = start + imageHtml.length;
            
            updateStatus('图片已作为免懒加载元素插入！', 'success');
            closeImageUrlModal();
        }
    });

    cancelImageUrlBtn.addEventListener('click', closeImageUrlModal);

    manageHomepageBtn.addEventListener('click', openHomepageModal);
    closeHomepageModalBtn.addEventListener('click', closeHomepageModal);
    addCategoryRowBtn.addEventListener('click', () => {
        categoryEditorContainer.appendChild(createCategoryRow());
    });
    saveHomepageBtn.addEventListener('click', saveHomepageConfig);

    // 选择本地封面图片
    selectCoverBtn.addEventListener('click', async () => {
        const imageAbsolutePath = await window.electronAPI.selectImage();
        if (imageAbsolutePath) {
            const relativePath = await window.electronAPI.processLocalImage(imageAbsolutePath);
            if (relativePath) {
                coverInput.value = relativePath;
            } else {
                updateStatus('处理本地封面图片失败', 'error');
            }
        }
    });

    // 选择本地横幅图片
    selectTopImgBtn.addEventListener('click', async () => {
        const imageAbsolutePath = await window.electronAPI.selectImage();
        if (imageAbsolutePath) {
            const relativePath = await window.electronAPI.processLocalImage(imageAbsolutePath);
            if (relativePath) {
                topImgInput.value = relativePath;
            } else {
                updateStatus('处理本地横幅图片失败', 'error');
            }
        }
    });


    // 点击“本地预览”
    previewBtn.addEventListener('click', async () => {
        updateStatus('正在启动本地预览服务器...', 'loading');
        const result = await window.electronAPI.startPreview();
        if (result.success) {
            updateStatus(result.message, 'success');
            previewBtn.style.display = 'none';
            stopPreviewBtn.style.display = 'inline-block';
        } else {
            updateStatus(`预览失败: ${result.message}`, 'error');
        }
    });

    // 点击“停止预览”
    stopPreviewBtn.addEventListener('click', async () => {
        updateStatus('正在停止本地预览服务器...', 'loading');
        const result = await window.electronAPI.stopPreview();
        if (result.success) {
            updateStatus(result.message, 'success');
            previewBtn.style.display = 'inline-block';
            stopPreviewBtn.style.display = 'none';
        } else {
            updateStatus(`停止失败: ${result.message}`, 'error');
        }
    });

    // 点击文章列表
    postList.addEventListener('click', (e) => {
        if (e.target && e.target.matches('li')) {
            const fileName = e.target.dataset.fileName;
            if (fileName) {
                loadPostContent(fileName);
            }
        }
    });

    // 点击“新建文章”
    newPostBtn.addEventListener('click', clearEditor);

    // 点击“仅本地保存”
    saveLocalBtn.addEventListener('click', async () => {
        const postData = {
            fileName: currentPostFileName,
            title: titleInput.value,
            content: contentInput.value,
            tags: tagsInput.value,
            cover: coverInput.value,
            top_img: topImgInput.value, // 新增
            description: descriptionInput.value,
            sticky: stickyInput.value,
            date: dateInput.value,
            location: locationInput.value,
            toc: tocCheckbox.checked,
            copyright: copyrightCheckbox.checked,
            reward: rewardCheckbox.checked,
        };

        if (!postData.title) {
            updateStatus('错误：标题不能为空！', 'error');
            return;
        }

        updateStatus('正在本地保存...', 'loading');
        saveLocalBtn.disabled = true;
        try {
            const result = await window.electronAPI.savePostLocal(postData);
            if (result.success) {
                updateStatus(result.message, 'success');
                currentPostFileName = result.newFileName;
                await loadPosts();
            } else {
                throw new Error(result.message);
            }
        } catch (error) {
            updateStatus(`保存失败: ${error.message}`, 'error');
        } finally {
            saveLocalBtn.disabled = false;
        }
    });

    // 点击“本地删除”
    deleteLocalBtn.addEventListener('click', async () => {
        if (!currentPostFileName) {
            updateStatus('错误：没有选中的文章可删除', 'error');
            return;
        }
        if (!confirm(`确定要从本地删除文章 "${currentPostFileName}" 吗？`)) return;

        updateStatus(`正在本地删除...`, 'loading');
        deleteLocalBtn.disabled = true;
        try {
            const result = await window.electronAPI.deletePostLocal(currentPostFileName);
            if (result.success) {
                updateStatus(result.message, 'success');
                clearEditor();
                await loadPosts();
            } else {
                throw new Error(result.message);
            }
        } catch (error) {
            updateStatus(`删除失败: ${error.message}`, 'error');
        } finally {
            deleteLocalBtn.disabled = false;
        }
    });

    // 点击“发布到 Cloudflare”
    publishBtn.addEventListener('click', async () => {
        if (!confirm('确定要将所有本地更改（新建、修改、删除）发布到线上吗？')) return;

        updateStatus('正在发布所有更改...', 'loading');
        publishBtn.disabled = true;
        try {
            const result = await window.electronAPI.publishChanges();
            if (result.success) {
                updateStatus(result.message, 'success');
            } else {
                throw new Error(result.message);
            }
        } catch (error) {
            updateStatus(`发布失败: ${error.message}`, 'error');
        } finally {
            publishBtn.disabled = false;
        }
    });

    // --- Initial Load ---
    loadPosts();
});
