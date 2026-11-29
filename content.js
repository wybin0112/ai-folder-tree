(function () {
  if (document.getElementById('aft-floating-btn')) return;

  // ---------- 创建入口按钮 ----------
  const floatBtn = document.createElement('button');
  floatBtn.id = 'aft-floating-btn';
  floatBtn.title = 'AI 文件夹树加载器';
  floatBtn.textContent = '📁';
  document.body.appendChild(floatBtn);

  // ---------- 创建面板 ----------
  const panel = document.createElement('div');
  panel.id = 'aft-panel';
  panel.style.display = 'none';
  panel.innerHTML = `
    <div id="aft-header">
      <span>📁 文件夹树加载器</span>
      <button id="aft-close">✕</button>
    </div>
    <div id="aft-body">
      <div id="aft-actions">
        <button class="aft-btn" id="aft-pick">选择文件夹</button>
        <button class="aft-btn" id="aft-copy-tree">复制文件树</button>
      </div>
      <pre id="aft-tree">尚未选择文件夹。</pre>
      <div id="aft-status"></div>
    </div>
  `;
  document.body.appendChild(panel);

  const floatBtnEl = document.getElementById('aft-floating-btn');
  const closeBtn = document.getElementById('aft-close');
  const pickBtn = document.getElementById('aft-pick');
  const copyTreeBtn = document.getElementById('aft-copy-tree');
  const treeEl = document.getElementById('aft-tree');
  const statusEl = document.getElementById('aft-status');

  let currentTree = []; // 树形数据
  let currentRootName = '';

  // ---------- 打开 / 关闭面板 ----------
  floatBtnEl.addEventListener('click', () => {
    panel.style.display = panel.style.display === 'none' ? 'flex' : 'none';
  });
  closeBtn.addEventListener('click', () => {
    panel.style.display = 'none';
  });

  // ---------- 选择文件夹并递归 ----------
  pickBtn.addEventListener('click', async () => {
    if (!window.showDirectoryPicker) {
      statusEl.textContent = '当前浏览器不支持 showDirectoryPicker（请使用 Chrome / Edge / QQ 浏览器最新版）。';
      return;
    }

    try {
      const dirHandle = await window.showDirectoryPicker({ mode: 'read' });
      currentRootName = dirHandle.name;
      statusEl.textContent = '正在扫描…';
      treeEl.textContent = '';

      currentTree = await walkDirectory(dirHandle, '');
      renderTree(currentTree);
      statusEl.textContent = `完成：根目录「${currentRootName}」，共 ${countFiles(currentTree)} 个文件。`;
    } catch (err) {
      if (err.name === 'AbortError') {
        statusEl.textContent = '已取消选择。';
      } else {
        statusEl.textContent = '读取失败：' + err.message;
      }
    }
  });

  // ---------- 递归遍历目录 ----------
  async function walkDirectory(dirHandle, parentPath) {
    const nodes = [];
    for await (const entry of dirHandle.values()) {
      const fullPath = parentPath ? parentPath + '/' + entry.name : entry.name;

      if (entry.kind === 'directory') {
        const children = await walkDirectory(entry, fullPath);
        nodes.push({
          type: 'dir',
          name: entry.name,
          path: fullPath,
          children
        });
      } else {
        nodes.push({
          type: 'file',
          name: entry.name,
          path: fullPath,
          handle: entry
        });
      }
    }
    // 目录在前，文件在后，同类型按名称排序
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return nodes;
  }

  // ---------- 渲染树形文本 ----------
  function renderTree(nodes) {
    const lines = [];
    renderNodes(nodes, 0, lines);
    treeEl.textContent = lines.join('\n');
    // 同时给每个文件行加复制按钮（用 DOM 重建，避免 textContent 覆盖按钮）
    buildInteractiveTree(nodes);
  }

  function renderNodes(nodes, depth, lines) {
    nodes.forEach((node, index) => {
      const isLast = index === nodes.length - 1;
      const indent = '  '.repeat(depth);
      const branch = depth === 0 ? '' : (isLast ? '└─ ' : '├─ ');
      lines.push(indent + branch + (node.type === 'dir' ? '📁 ' : '📄 ') + node.name);

      if (node.type === 'dir' && node.children.length) {
        renderNodes(node.children, depth + 1, lines);
      }
    });
  }

  // ---------- 可交互树（每个文件旁边有“复制内容”） ----------
  function buildInteractiveTree(nodes) {
    treeEl.textContent = '';
    const container = document.createElement('div');
    renderInteractiveNodes(nodes, 0, container);
    treeEl.appendChild(container);
  }

  function renderInteractiveNodes(nodes, depth, parentEl) {
    nodes.forEach((node) => {
      const row = document.createElement('div');
      row.className = 'aft-file-row';
      row.style.paddingLeft = depth * 16 + 'px';

      const icon = document.createElement('span');
      icon.textContent = node.type === 'dir' ? '📁' : '📄';

      const pathSpan = document.createElement('span');
      pathSpan.className = 'aft-file-path';
      pathSpan.textContent = node.name;

      row.appendChild(icon);
      row.appendChild(pathSpan);

      if (node.type === 'file') {
        const copyBtn = document.createElement('button');
        copyBtn.className = 'aft-copy-file';
        copyBtn.textContent = '复制内容';
        copyBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          try {
            const file = await node.handle.getFile();
            const text = await file.text();
            await navigator.clipboard.writeText(text);
            copyBtn.textContent = '已复制';
            setTimeout(() => (copyBtn.textContent = '复制内容'), 1500);
          } catch (err) {
            copyBtn.textContent = '失败';
            setTimeout(() => (copyBtn.textContent = '复制内容'), 1500);
          }
        });
        row.appendChild(copyBtn);
      }

      parentEl.appendChild(row);

      if (node.type === 'dir' && node.children.length) {
        renderInteractiveNodes(node.children, depth + 1, parentEl);
      }
    });
  }

  // ---------- 复制整棵树（带缩进和路径） ----------
  copyTreeBtn.addEventListener('click', async () => {
    if (!currentTree.length) {
      statusEl.textContent = '请先选择一个文件夹。';
      return;
    }
    const lines = [];
    lines.push(`根目录：${currentRootName}`);
    lines.push('');
    renderNodes(currentTree, 0, lines);
    lines.push('');
    lines.push('（以上为完整目录层级，文件路径相对于根目录。）');
    const text = lines.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      statusEl.textContent = '文件树已复制到剪贴板，可以直接粘贴到 AI 对话框。';
    } catch (err) {
      statusEl.textContent = '复制失败，请手动选择文本复制。';
      // 兜底：选中 treeEl 文本
      const range = document.createRange();
      range.selectNodeContents(treeEl);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
  });

  // ---------- 统计文件数 ----------
  function countFiles(nodes) {
    let n = 0;
    for (const node of nodes) {
      if (node.type === 'file') n++;
      else n += countFiles(node.children);
    }
    return n;
  }
})();