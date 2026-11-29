(function () {
  if (document.getElementById('aft-floating-btn')) return;

  // ========== 平台适配器 ==========
  // 每个平台需要提供：如何找到文件输入框（可能异步出现），如何找到文本输入框
  const platformAdapters = {
    doubao: {
      host: 'doubao.com',
      // 豆包的 file input 可能延迟出现，用轮询等待
      getFileInput: async () => {
        for (let i = 0; i < 20; i++) {
          const inputs = document.querySelectorAll('input[type="file"]');
          if (inputs.length) return inputs[0];
          await new Promise(r => setTimeout(r, 300));
        }
        return null;
      },
      getTextInput: () =>
        document.querySelector('[contenteditable="true"][role="textbox"]') ||
        document.querySelector('div[contenteditable="true"]')
    },
    deepseek: {
      host: 'deepseek.com',
      getFileInput: () => document.querySelector('input[type="file"]'),
      getTextInput: () =>
        document.querySelector('textarea') ||
        document.querySelector('[contenteditable="true"]')
    },
    // 其他平台默认适配器：通用查找
    default: {
      getFileInput: () => document.querySelector('input[type="file"]'),
      getTextInput: () =>
        document.querySelector('textarea') ||
        document.querySelector('[contenteditable="true"]')
    }
  };

  function getAdapter() {
    const host = location.hostname;
    if (host.includes('doubao.com')) return platformAdapters.doubao;
    if (host.includes('deepseek.com')) return platformAdapters.deepseek;
    return platformAdapters.default;
  }

  // ========== 基础 UI（沿用之前，增加两个按钮） ==========
  const floatBtn = document.createElement('button');
  floatBtn.id = 'aft-floating-btn';
  floatBtn.title = 'AI 多文件夹自动加载器';
  floatBtn.textContent = '📁';
  document.body.appendChild(floatBtn);

  const panel = document.createElement('div');
  panel.id = 'aft-panel';
  panel.style.display = 'none';
  panel.innerHTML = `
    <div id="aft-header">
      <span>📁 自动加载器</span>
      <button id="aft-close">✕</button>
    </div>
    <div id="aft-body">
      <div id="aft-actions">
        <button class="aft-btn" id="aft-pick">添加文件夹</button>
        <button class="aft-btn" id="aft-clear">清空全部</button>
        <button class="aft-btn" id="aft-inject-all" style="background:#2563eb;color:#fff;border-color:#2563eb;">注入全部到对话框</button>
        <button class="aft-btn" id="aft-insert-tree">插入目录树</button>
      </div>
      <div id="aft-roots"></div>
      <pre id="aft-tree">尚未添加文件夹。</pre>
      <div id="aft-status"></div>
    </div>
  `;
  document.body.appendChild(panel);

  const floatBtnEl = document.getElementById('aft-floating-btn');
  const closeBtn = document.getElementById('aft-close');
  const pickBtn = document.getElementById('aft-pick');
  const clearBtn = document.getElementById('aft-clear');
  const injectAllBtn = document.getElementById('aft-inject-all');
  const insertTreeBtn = document.getElementById('aft-insert-tree');
  const rootsEl = document.getElementById('aft-roots');
  const treeEl = document.getElementById('aft-tree');
  const statusEl = document.getElementById('aft-status');

  // roots: [{ name, handle, tree }]
  let roots = [];

  floatBtnEl.addEventListener('click', () => {
    panel.style.display = panel.style.display === 'none' ? 'flex' : 'none';
  });
  closeBtn.addEventListener('click', () => {
    panel.style.display = 'none';
  });

  // ========== 添加文件夹（沿用） ==========
  pickBtn.addEventListener('click', async () => {
    if (!window.showDirectoryPicker) {
      statusEl.textContent = '当前浏览器不支持 showDirectoryPicker。';
      return;
    }
    try {
      const dirHandle = await window.showDirectoryPicker({ mode: 'read' });
      statusEl.textContent = `正在扫描「${dirHandle.name}」…`;
      const tree = await walkDirectory(dirHandle, '');
      roots.push({ name: dirHandle.name, handle: dirHandle, tree });
      renderRoots();
      renderMergedTree();
      statusEl.textContent = `已添加「${dirHandle.name}」，共 ${roots.length} 个根文件夹。`;
    } catch (err) {
      if (err.name !== 'AbortError') statusEl.textContent = '读取失败：' + err.message;
    }
  });

  clearBtn.addEventListener('click', () => {
    roots = [];
    renderRoots();
    treeEl.textContent = '尚未添加文件夹。';
    statusEl.textContent = '已清空。';
  });

  async function walkDirectory(dirHandle, parentPath) {
    const nodes = [];
    for await (const entry of dirHandle.values()) {
      const fullPath = parentPath ? parentPath + '/' + entry.name : entry.name;
      if (entry.kind === 'directory') {
        nodes.push({ type: 'dir', name: entry.name, path: fullPath, children: await walkDirectory(entry, fullPath) });
      } else {
        nodes.push({ type: 'file', name: entry.name, path: fullPath, handle: entry });
      }
    }
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return nodes;
  }

  // ========== 核心：注入全部文件到对话框 ==========
  injectAllBtn.addEventListener('click', async () => {
    if (!roots.length) {
      statusEl.textContent = '请先添加至少一个文件夹。';
      return;
    }

    const adapter = getAdapter();
    const fileInput = await adapter.getFileInput();
    if (!fileInput) {
      statusEl.textContent = '未找到文件上传入口。该平台可能不支持自动注入，请手动上传。';
      return;
    }

    statusEl.textContent = '正在收集文件…';
    const allFiles = await collectAllFiles(roots);

    if (!allFiles.length) {
      statusEl.textContent = '没有可注入的文件。';
      return;
    }

    // 用 DataTransfer 构造文件列表
    const dt = new DataTransfer();
    allFiles.forEach(f => dt.items.add(f));

    try {
      fileInput.files = dt.files; // 扩展权限下可以直接赋值
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      statusEl.textContent = `已注入 ${allFiles.length} 个文件到上传入口。请检查对话框中是否出现附件。`;
    } catch (err) {
      statusEl.textContent = '注入失败：' + err.message + '（该平台可能限制了程序化赋值）';
    }
  });

  async function collectAllFiles(roots) {
    const files = [];
    async function walk(nodes) {
      for (const node of nodes) {
        if (node.type === 'file') {
          try {
            const file = await node.handle.getFile();
            files.push(file);
          } catch (_) {}
        } else if (node.children) {
          await walk(node.children);
        }
      }
    }
    for (const root of roots) await walk(root.tree);
    return files;
  }

  // ========== 插入目录树文本到输入框 ==========
  insertTreeBtn.addEventListener('click', async () => {
    if (!roots.length) {
      statusEl.textContent = '请先添加文件夹。';
      return;
    }

    const adapter = getAdapter();
    const textInput = adapter.getTextInput();
    if (!textInput) {
      statusEl.textContent = '未找到文本输入框。';
      return;
    }

    const treeText = buildTreeText();
    try {
      await insertTextIntoInput(textInput, treeText);
      statusEl.textContent = '目录树已插入输入框。';
    } catch (err) {
      statusEl.textContent = '插入失败：' + err.message;
    }
  });

  function buildTreeText() {
    const lines = [];
    roots.forEach(root => {
      lines.push(`📁 ${root.name}/`);
      renderNodesForCopy(root.tree, 1, lines);
      lines.push('');
    });
    lines.push('（以上为完整目录层级，文件路径相对于各自根目录。）');
    return lines.join('\n');
  }

  function renderNodesForCopy(nodes, depth, lines) {
    nodes.forEach((node, index) => {
      const isLast = index === nodes.length - 1;
      const indent = '  '.repeat(depth);
      const branch = depth === 0 ? '' : (isLast ? '└─ ' : '├─ ');
      lines.push(indent + branch + (node.type === 'dir' ? '📁 ' : '📄 ') + node.name);
      if (node.type === 'dir' && node.children.length) {
        renderNodesForCopy(node.children, depth + 1, lines);
      }
    });
  }

  // 向输入框插入文本：兼容 textarea 和 contenteditable
  async function insertTextIntoInput(el, text) {
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      const start = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? el.value.length;
      el.value = el.value.slice(0, start) + text + el.value.slice(end);
      el.selectionStart = el.selectionEnd = start + text.length;
      // 触发 React/Vue 能感知的 input 事件
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }

    // contenteditable
    el.focus();
    const sel = window.getSelection();
    const range = sel.rangeCount ? sel.getRangeAt(0) : document.createRange();
    if (!sel.rangeCount) {
      range.selectNodeContents(el);
      range.collapse(false);
    }
    range.deleteContents();
    const textNode = document.createTextNode(text);
    range.insertNode(textNode);
    range.setStartAfter(textNode);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // ========== 渲染（沿用上一轮，略作精简） ==========
  function renderRoots() { /* 同上一轮 renderRoots，保持不变 */ }
  function renderMergedTree() { /* 同上一轮 renderMergedTree，保持不变 */ }
  function renderInteractiveNodes(nodes, depth, parentEl) { /* 同上一轮，保持不变 */ }
})();