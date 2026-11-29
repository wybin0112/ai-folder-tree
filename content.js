(function () {
  if (document.getElementById('aft-floating-btn')) return;

  const floatBtn = document.createElement('button');
  floatBtn.id = 'aft-floating-btn';
  floatBtn.title = 'AI 多文件夹树加载器';
  floatBtn.textContent = '📁';
  document.body.appendChild(floatBtn);

  const panel = document.createElement('div');
  panel.id = 'aft-panel';
  panel.style.display = 'none';
  panel.innerHTML = `
    <div id="aft-header">
      <span>📁 多文件夹树加载器</span>
      <button id="aft-close">✕</button>
    </div>
    <div id="aft-body">
      <div id="aft-actions">
        <button class="aft-btn" id="aft-pick">添加文件夹</button>
        <button class="aft-btn" id="aft-clear">清空全部</button>
        <button class="aft-btn" id="aft-copy-tree">复制合并文件树</button>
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
  const copyTreeBtn = document.getElementById('aft-copy-tree');
  const rootsEl = document.getElementById('aft-roots');
  const treeEl = document.getElementById('aft-tree');
  const statusEl = document.getElementById('aft-status');

  // 每个元素：{ name, handle, tree }
  let roots = [];

  floatBtnEl.addEventListener('click', () => {
    panel.style.display = panel.style.display === 'none' ? 'flex' : 'none';
  });
  closeBtn.addEventListener('click', () => {
    panel.style.display = 'none';
  });

  // ---------- 核心：添加一个文件夹 ----------
  pickBtn.addEventListener('click', async () => {
    if (!window.showDirectoryPicker) {
      statusEl.textContent = '当前浏览器不支持 showDirectoryPicker（请使用 Chrome / Edge / QQ 浏览器最新版）。';
      return;
    }

    try {
      const dirHandle = await window.showDirectoryPicker({ mode: 'read' });
      statusEl.textContent = `正在扫描「${dirHandle.name}」…`;

      const tree = await walkDirectory(dirHandle, '');
      roots.push({ name: dirHandle.name, handle: dirHandle, tree });

      renderRoots();
      renderMergedTree();
      statusEl.textContent = `已添加「${dirHandle.name}」，当前共 ${roots.length} 个根文件夹。`;
    } catch (err) {
      if (err.name === 'AbortError') {
        statusEl.textContent = '已取消选择。';
      } else {
        statusEl.textContent = '读取失败：' + err.message;
      }
    }
  });

  // ---------- 清空 ----------
  clearBtn.addEventListener('click', () => {
    roots = [];
    renderRoots();
    treeEl.textContent = '尚未添加文件夹。';
    statusEl.textContent = '已清空所有文件夹。';
  });

  // ---------- 递归遍历（保持不变） ----------
  async function walkDirectory(dirHandle, parentPath) {
    const nodes = [];
    for await (const entry of dirHandle.values()) {
      const fullPath = parentPath ? parentPath + '/' + entry.name : entry.name;

      if (entry.kind === 'directory') {
        const children = await walkDirectory(entry, fullPath);
        nodes.push({ type: 'dir', name: entry.name, path: fullPath, children });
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

  // ---------- 渲染“已添加的根文件夹”列表（带移除按钮） ----------
  function renderRoots() {
    rootsEl.innerHTML = '';
    if (!roots.length) return;

    roots.forEach((root, index) => {
      const row = document.createElement('div');
      row.className = 'aft-file-row';
      row.style.padding = '2px 0';

      const icon = document.createElement('span');
      icon.textContent = '📁';

      const name = document.createElement('span');
      name.className = 'aft-file-path';
      name.textContent = root.name;

      const removeBtn = document.createElement('button');
      removeBtn.className = 'aft-copy-file';
      removeBtn.textContent = '移除';
      removeBtn.addEventListener('click', () => {
        roots.splice(index, 1);
        renderRoots();
        renderMergedTree();
      });

      row.appendChild(icon);
      row.appendChild(name);
      row.appendChild(removeBtn);
      rootsEl.appendChild(row);
    });
  }

  // ---------- 渲染合并后的树（每个根文件夹作为顶层节点） ----------
  function renderMergedTree() {
    treeEl.textContent = '';
    if (!roots.length) {
      treeEl.textContent = '尚未添加文件夹。';
      return;
    }

    const container = document.createElement('div');
    roots.forEach((root) => {
      const rootRow = document.createElement('div');
      rootRow.className = 'aft-file-row';
      rootRow.style.paddingLeft = '0';

      const icon = document.createElement('span');
      icon.textContent = '📁';
      const name = document.createElement('span');
      name.className = 'aft-file-path';
      name.textContent = root.name + '/';
      name.style.fontWeight = '600';

      rootRow.appendChild(icon);
      rootRow.appendChild(name);
      container.appendChild(rootRow);

      renderInteractiveNodes(root.tree, 1, container);
    });

    treeEl.appendChild(container);
  }

  // ---------- 交互式树节点（保持不变） ----------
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

  // ---------- 复制合并文件树 ----------
  copyTreeBtn.addEventListener('click', async () => {
    if (!roots.length) {
      statusEl.textContent = '请先添加至少一个文件夹。';
      return;
    }

    const lines = [];
    roots.forEach((root) => {
      lines.push(`📁 ${root.name}/`);
      renderNodesForCopy(root.tree, 1, lines);
      lines.push('');
    });
    lines.push('（以上为多个根文件夹的合并目录层级，文件路径相对于各自根目录。）');

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      statusEl.textContent = '合并文件树已复制到剪贴板，可直接粘贴到 AI 对话框。';
    } catch (err) {
      statusEl.textContent = '复制失败，请手动选择树形文本复制。';
    }
  });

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
})();