(function () {
  if (document.getElementById('aft-floating-btn')) return;

  // ========== 平台适配器 ==========
  const platformAdapters = {
    doubao: {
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
      getFileInput: () => document.querySelector('input[type="file"]'),
      getTextInput: () =>
        document.querySelector('textarea') ||
        document.querySelector('[contenteditable="true"]')
    },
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

  // ========== UI ==========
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
      </div>
      <div id="aft-actions2">
        <button class="aft-btn" id="aft-collapse-all">全部折叠</button>
        <button class="aft-btn" id="aft-expand-all">全部展开</button>
        <button class="aft-btn" id="aft-inject-all" style="background:#2563eb;color:#fff;border-color:#2563eb;">注入全部到对话框</button>
        <button class="aft-btn" id="aft-insert-tree">插入目录树</button>
      </div>
      <div id="aft-roots"></div>
      <pre id="aft-tree">尚未添加文件夹。</pre>
      <div id="aft-status"></div>
    </div>
  `;
  document.body.appendChild(panel);

  const $ = id => document.getElementById(id);
  const floatBtnEl = $('aft-floating-btn');
  const closeBtn = $('aft-close');
  const pickBtn = $('aft-pick');
  const clearBtn = $('aft-clear');
  const collapseAllBtn = $('aft-collapse-all');
  const expandAllBtn = $('aft-expand-all');
  const injectAllBtn = $('aft-inject-all');
  const insertTreeBtn = $('aft-insert-tree');
  const rootsEl = $('aft-roots');
  const treeEl = $('aft-tree');
  const statusEl = $('aft-status');

  let roots = [];

  floatBtnEl.addEventListener('click', () => {
    panel.style.display = panel.style.display === 'none' ? 'flex' : 'none';
  });
  closeBtn.addEventListener('click', () => { panel.style.display = 'none'; });

  // ========== 添加 / 清空 ==========
  pickBtn.addEventListener('click', async () => {
    if (!window.showDirectoryPicker) {
      statusEl.textContent = '当前浏览器不支持 showDirectoryPicker。';
      return;
    }
    try {
      const dirHandle = await window.showDirectoryPicker({ mode: 'read' });
      statusEl.textContent = `正在扫描「${dirHandle.name}」…`;
      const tree = await walkDirectory(dirHandle, '');
      roots.push({ name: dirHandle.name, handle: dirHandle, tree, collapsed: false });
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
    renderMergedTree();
    statusEl.textContent = '已清空。';
  });

  // ========== 全部折叠 / 展开 ==========
  collapseAllBtn.addEventListener('click', () => {
    if (!roots.length) return;
    roots.forEach(r => { r.collapsed = true; setAllCollapsed(r.tree, true); });
    renderMergedTree();
  });

  expandAllBtn.addEventListener('click', () => {
    if (!roots.length) return;
    roots.forEach(r => { r.collapsed = false; setAllCollapsed(r.tree, false); });
    renderMergedTree();
  });

  function setAllCollapsed(nodes, value) {
    nodes.forEach(n => {
      n.collapsed = value;
      if (n.type === 'dir' && n.children) setAllCollapsed(n.children, value);
    });
  }

  // ========== 目录遍历 ==========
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

  // ========== 渲染根文件夹列表 ==========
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

      const treeBtn = document.createElement('button');
      treeBtn.className = 'aft-copy-file';
      treeBtn.textContent = '插入目录树';
      treeBtn.title = '只把这个文件夹的目录层级插入输入框';
      treeBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await insertTreeForRoots([root], `「${root.name}」`);
      });

      const injectBtn = document.createElement('button');
      injectBtn.className = 'aft-copy-file';
      injectBtn.textContent = '注入';
      injectBtn.title = '只把这个文件夹的文件注入对话框';
      injectBtn.style.background = '#2563eb';
      injectBtn.style.color = '#fff';
      injectBtn.style.borderColor = '#2563eb';
      injectBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await injectFiles([root], `「${root.name}」`);
      });

      const removeBtn = document.createElement('button');
      removeBtn.className = 'aft-copy-file';
      removeBtn.textContent = '移除';
      removeBtn.title = '从列表中移除这个文件夹（不会删除本地文件）';
      removeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const removedName = root.name;
        roots.splice(index, 1);
        renderRoots();
        renderMergedTree();
        statusEl.textContent = `已移除「${removedName}」。`;
      });

      row.appendChild(icon);
      row.appendChild(name);
      row.appendChild(treeBtn);
      row.appendChild(injectBtn);
      row.appendChild(removeBtn);
      rootsEl.appendChild(row);
    });
  }

  // ========== 渲染合并树 ==========
  function renderMergedTree() {
    treeEl.textContent = '';
    if (!roots.length) {
      treeEl.textContent = '尚未添加文件夹。';
      return;
    }
    const container = document.createElement('div');

    roots.forEach((root) => {
      if (root.collapsed === undefined) root.collapsed = false;

      const rootRow = document.createElement('div');
      rootRow.className = 'aft-file-row aft-dir-row';
      rootRow.style.paddingLeft = '0';

      const arrow = document.createElement('span');
      arrow.className = 'aft-arrow';
      arrow.textContent = root.collapsed ? '▶' : '▼';

      const icon = document.createElement('span');
      icon.textContent = '📁';
      const name = document.createElement('span');
      name.className = 'aft-file-path';
      name.textContent = root.name + '/';
      name.style.fontWeight = '600';

      rootRow.appendChild(arrow);
      rootRow.appendChild(icon);
      rootRow.appendChild(name);

      const childrenContainer = document.createElement('div');
      childrenContainer.style.display = root.collapsed ? 'none' : 'block';
      renderInteractiveNodes(root.tree, 1, childrenContainer, root.tree, root.name);

      rootRow.addEventListener('click', () => {
        root.collapsed = !root.collapsed;
        arrow.textContent = root.collapsed ? '▶' : '▼';
        childrenContainer.style.display = root.collapsed ? 'none' : 'block';
      });

      container.appendChild(rootRow);
      container.appendChild(childrenContainer);
    });

    treeEl.appendChild(container);
  }

  // ========== 渲染节点（内部子文件夹三按钮；文件：复制内容 + 移除文件） ==========
  function renderInteractiveNodes(nodes, depth, parentEl, parentArray, rootName) {
    nodes.forEach((node) => {
      if (node.type === 'dir') {
        if (node.collapsed === undefined) node.collapsed = depth >= 1;

        const row = document.createElement('div');
        row.className = 'aft-file-row aft-dir-row';
        row.style.paddingLeft = depth * 16 + 'px';
        row.style.flexWrap = 'wrap';
        row.style.alignItems = 'center';

        const arrow = document.createElement('span');
        arrow.className = 'aft-arrow';
        arrow.textContent = node.collapsed ? '▶' : '▼';

        const icon = document.createElement('span');
        icon.textContent = '📁';
        const name = document.createElement('span');
        name.className = 'aft-file-path';
        name.textContent = node.name;
        name.style.minWidth = '60px';

        row.appendChild(arrow);
        row.appendChild(icon);
        row.appendChild(name);

        const actions = document.createElement('span');
        actions.style.display = 'flex';
        actions.style.gap = '4px';
        actions.style.flexWrap = 'wrap';
        actions.style.marginLeft = 'auto';

        const subTreeBtn = document.createElement('button');
        subTreeBtn.className = 'aft-copy-file';
        subTreeBtn.textContent = '插入目录树';
        subTreeBtn.style.fontSize = '10px';
        subTreeBtn.style.padding = '1px 4px';
        subTreeBtn.title = '只把这个内部文件夹的目录层级插入输入框';
        subTreeBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const label = `「${rootName}/${node.path}」`;
          const pseudoRoot = { name: rootName + '/' + node.path, tree: node.children };
          await insertTreeForRoots([pseudoRoot], label);
        });

        const subInjectBtn = document.createElement('button');
        subInjectBtn.className = 'aft-copy-file';
        subInjectBtn.textContent = '注入';
        subInjectBtn.style.fontSize = '10px';
        subInjectBtn.style.padding = '1px 4px';
        subInjectBtn.style.background = '#2563eb';
        subInjectBtn.style.color = '#fff';
        subInjectBtn.style.borderColor = '#2563eb';
        subInjectBtn.title = '只把这个内部文件夹的文件注入对话框';
        subInjectBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const label = `「${rootName}/${node.path}」`;
          const pseudoRoot = { name: rootName + '/' + node.path, tree: node.children };
          await injectFiles([pseudoRoot], label);
        });

        const subRemoveBtn = document.createElement('button');
        subRemoveBtn.className = 'aft-copy-file';
        subRemoveBtn.textContent = '移除';
        subRemoveBtn.style.fontSize = '10px';
        subRemoveBtn.style.padding = '1px 4px';
        subRemoveBtn.title = '从树中移除这个内部文件夹（不会删除本地文件）';
        subRemoveBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = parentArray.indexOf(node);
          if (idx !== -1) parentArray.splice(idx, 1);
          renderMergedTree();
          statusEl.textContent = `已移除内部文件夹「${rootName}/${node.path}」（本地文件不受影响）。`;
        });

        actions.appendChild(subTreeBtn);
        actions.appendChild(subInjectBtn);
        actions.appendChild(subRemoveBtn);
        row.appendChild(actions);

        const childrenContainer = document.createElement('div');
        childrenContainer.style.display = node.collapsed ? 'none' : 'block';
        renderInteractiveNodes(node.children, depth + 1, childrenContainer, node.children, rootName);

        row.addEventListener('click', () => {
          node.collapsed = !node.collapsed;
          arrow.textContent = node.collapsed ? '▶' : '▼';
          childrenContainer.style.display = node.collapsed ? 'none' : 'block';
        });

        parentEl.appendChild(row);
        parentEl.appendChild(childrenContainer);
      } else {
        // ---------- 文件行 ----------
        const row = document.createElement('div');
        row.className = 'aft-file-row';
        row.style.paddingLeft = depth * 16 + 'px';
        row.style.flexWrap = 'wrap';
        row.style.alignItems = 'center';

        const spacer = document.createElement('span');
        spacer.className = 'aft-arrow aft-arrow-placeholder';
        spacer.textContent = '·';

        const icon = document.createElement('span');
        icon.textContent = '📄';
        const pathSpan = document.createElement('span');
        pathSpan.className = 'aft-file-path';
        pathSpan.textContent = node.name;

        row.appendChild(spacer);
        row.appendChild(icon);
        row.appendChild(pathSpan);

        const actions = document.createElement('span');
        actions.style.display = 'flex';
        actions.style.gap = '4px';
        actions.style.flexWrap = 'wrap';
        actions.style.marginLeft = 'auto';

        // —— 复制内容 ——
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

        // —— 移除文件 ——
        const removeFileBtn = document.createElement('button');
        removeFileBtn.className = 'aft-copy-file';
        removeFileBtn.textContent = '移除文件';
        removeFileBtn.style.fontSize = '10px';
        removeFileBtn.style.padding = '1px 4px';
        removeFileBtn.title = '从树中移除这个文件（不会删除本地文件）';
        removeFileBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = parentArray.indexOf(node);
          if (idx !== -1) parentArray.splice(idx, 1);
          renderMergedTree();
          statusEl.textContent = `已移除文件「${rootName}/${node.path}」（本地文件不受影响）。`;
        });

        actions.appendChild(copyBtn);
        actions.appendChild(removeFileBtn);
        row.appendChild(actions);

        parentEl.appendChild(row);
      }
    });
  }

  // ========== 注入 ==========
  async function injectFiles(rootSubset, label) {
    const adapter = getAdapter();
    const fileInput = await adapter.getFileInput();
    if (!fileInput) {
      statusEl.textContent = '未找到文件上传入口。该平台可能不支持自动注入，请手动上传。';
      return;
    }

    statusEl.textContent = `正在收集${label}的文件…`;
    const allFiles = await collectAllFiles(rootSubset);
    if (!allFiles.length) {
      statusEl.textContent = `${label} 中没有可注入的文件。`;
      return;
    }

    const dt = new DataTransfer();
    allFiles.forEach(f => dt.items.add(f));
    try {
      fileInput.files = dt.files;
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      statusEl.textContent = `已注入 ${allFiles.length} 个文件（${label}）。请检查对话框附件。`;
    } catch (err) {
      statusEl.textContent = '注入失败：' + err.message + '（该平台可能限制了程序化赋值）';
    }
  }

  injectAllBtn.addEventListener('click', async () => {
    if (!roots.length) { statusEl.textContent = '请先添加至少一个文件夹。'; return; }
    await injectFiles(roots, '全部文件夹');
  });

  async function collectAllFiles(rootSubset) {
    const files = [];
    async function walk(nodes) {
      for (const node of nodes) {
        if (node.type === 'file') {
          try { files.push(await node.handle.getFile()); } catch (_) {}
        } else if (node.children) {
          await walk(node.children);
        }
      }
    }
    for (const root of rootSubset) await walk(root.tree);
    return files;
  }

  // ========== 插入目录树 ==========
  async function insertTreeForRoots(rootSubset, label) {
    const adapter = getAdapter();
    const textInput = adapter.getTextInput();
    if (!textInput) {
      statusEl.textContent = '未找到文本输入框。';
      return;
    }
    const treeText = buildTreeTextForRoots(rootSubset);
    try {
      await insertTextIntoInput(textInput, treeText);
      statusEl.textContent = `目录树已插入输入框（${label}）。`;
    } catch (err) {
      statusEl.textContent = '插入失败：' + err.message;
    }
  }

  insertTreeBtn.addEventListener('click', async () => {
    if (!roots.length) { statusEl.textContent = '请先添加文件夹。'; return; }
    await insertTreeForRoots(roots, '全部文件夹');
  });

  function buildTreeTextForRoots(rootSubset) {
    const lines = [];
    rootSubset.forEach(root => {
      lines.push(`📁 ${root.name}/`);
      renderNodesForCopy(root.tree, 1, lines);
      lines.push('');
    });
    lines.push(rootSubset.length > 1
      ? '（以上为多个根文件夹的合并目录层级，文件路径相对于各自根目录。）'
      : '（以上为完整目录层级，文件路径相对于根目录。）');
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

  async function insertTextIntoInput(el, text) {
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      const start = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? el.value.length;
      el.value = el.value.slice(0, start) + text + el.value.slice(end);
      el.selectionStart = el.selectionEnd = start + text.length;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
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
})();