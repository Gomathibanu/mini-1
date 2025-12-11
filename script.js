/* script.js
   Pro Note App
   Features:
   - Create, edit, delete notes
   - Persistent storage via localStorage
   - Inline auto-save with debounce
   - Color-coded notes
   - Pin notes (pinned appear first)
   - Tags and search/filter
   - Markdown preview using marked.js
   - Export / Import JSON backup
   - Copy note content
   - Drag to reorder (basic)
*/

(() => {
    'use strict';
  
    // Elements
    const addBtn = document.getElementById('addBtn');
    const main = document.getElementById('main');
    const template = document.getElementById('note-template');
    const searchInput = document.getElementById('search');
    const filterColor = document.getElementById('filterColor');
    const exportBtn = document.getElementById('exportBtn');
    const importFile = document.getElementById('importFile');
    const clearAllBtn = document.getElementById('clearAll');
    const countAll = document.getElementById('countAll');
    const countPinned = document.getElementById('countPinned');
  
    const STORAGE_KEY = 'pro_notes_v1';
  
    // Utility: debounce
    function debounce(fn, wait = 300) {
      let t;
      return (...args) => {
        clearTimeout(t);
        t = setTimeout(() => fn.apply(this, args), wait);
      };
    }
  
    // Generate unique id
    function uid() {
      return 'n_' + Date.now().toString(36) + Math.random().toString(36).slice(2,8);
    }
  
    // Save notes to localStorage
    function saveNotes() {
      const notes = [];
      document.querySelectorAll('.note').forEach(node => {
        const id = node.dataset.id;
        const title = node.querySelector('.title').value.trim();
        const content = node.querySelector('.content').value;
        const color = node.dataset.color || 'white';
        const pinned = node.classList.contains('pinned');
        const tags = node.querySelector('.tags').value.split(',').map(t => t.trim()).filter(Boolean);
        const order = Number(node.dataset.order || 0);
        const updated = node.dataset.updated || new Date().toISOString();
        notes.push({ id, title, content, color, pinned, tags, order, updated });
      });
  
      localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
      updateStats();
    }
  
    const debouncedSave = debounce(saveNotes, 400);
  
    // Load notes from localStorage
    function loadNotes() {
      main.innerHTML = '';
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      try {
        const notes = JSON.parse(raw);
        // Sort: pinned first, then by order (or updated desc)
        notes.sort((a,b) => {
          if (a.pinned && !b.pinned) return -1;
          if (!a.pinned && b.pinned) return 1;
          if ((a.order || 0) !== (b.order || 0)) return (a.order || 0) - (b.order || 0);
          return (b.updated || '').localeCompare(a.updated || '');
        });
        notes.forEach(n => createNoteElement(n, false));
      } catch (e) {
        console.error('Failed to parse notes', e);
      }
      updateStats();
    }
  
    // Create note element and attach events
    function createNoteElement(data = {}, save = true) {
      const clone = template.content.firstElementChild.cloneNode(true);
      const id = data.id || uid();
      clone.dataset.id = id;
      clone.dataset.color = data.color || 'white';
      clone.dataset.order = data.order || Date.now();
      clone.dataset.updated = data.updated || new Date().toISOString();
  
      const titleEl = clone.querySelector('.title');
      const contentEl = clone.querySelector('.content');
      const colorEl = clone.querySelector('.color');
      const deleteBtn = clone.querySelector('.delete');
      const previewBtn = clone.querySelector('.preview');
      const previewArea = clone.querySelector('.preview-area');
      const tagsEl = clone.querySelector('.tags');
      const pinBtn = clone.querySelector('.pin');
      const timestamp = clone.querySelector('.timestamp');
      const copyBtn = clone.querySelector('.copy');
  
      // Populate
      titleEl.value = data.title || '';
      contentEl.value = data.content || '';
      colorEl.value = data.color || 'white';
      tagsEl.value = (data.tags || []).join(', ');
      if (data.pinned) clone.classList.add('pinned'), pinBtn.classList.add('pinned');
  
      // Set background color attribute
      clone.style.background = ''; // let CSS handle via data-color
      clone.dataset.color = colorEl.value;
  
      // Timestamp
      function updateTimestamp() {
        const d = new Date(clone.dataset.updated || Date.now());
        timestamp.textContent = d.toLocaleString();
      }
      updateTimestamp();
  
      // Auto-save on input
      contentEl.addEventListener('input', () => {
        clone.dataset.updated = new Date().toISOString();
        updateTimestamp();
        // If preview visible, update it live
        if (!previewArea.hidden) renderPreview(previewArea, contentEl.value);
        debouncedSave();
      });
  
      titleEl.addEventListener('input', () => {
        clone.dataset.updated = new Date().toISOString();
        updateTimestamp();
        debouncedSave();
      });
  
      tagsEl.addEventListener('input', debounce(() => {
        clone.dataset.updated = new Date().toISOString();
        updateTimestamp();
        debouncedSave();
      }, 500));
  
      // Color change
      colorEl.addEventListener('change', (e) => {
        clone.dataset.color = e.target.value;
        clone.dataset.updated = new Date().toISOString();
        updateTimestamp();
        debouncedSave();
      });
  
      // Delete
      deleteBtn.addEventListener('click', () => {
        if (!confirm('Delete this note?')) return;
        clone.remove();
        saveNotes();
      });
  
      // Preview toggle
      previewBtn.addEventListener('click', () => {
        const isHidden = previewArea.hidden;
        previewArea.hidden = !isHidden;
        if (!previewArea.hidden) renderPreview(previewArea, contentEl.value);
      });
  
      // Pin toggle
      pinBtn.addEventListener('click', () => {
        const pinned = clone.classList.toggle('pinned');
        pinBtn.classList.toggle('pinned', pinned);
        clone.dataset.updated = new Date().toISOString();
        updateTimestamp();
        // Reorder: move pinned to top
        reorderAfterPin();
        debouncedSave();
      });
  
      // Copy content
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(`${titleEl.value}\n\n${contentEl.value}`);
          copyBtn.title = 'Copied';
          setTimeout(() => copyBtn.title = 'Copy note', 1200);
        } catch (err) {
          console.warn('Copy failed', err);
        }
      });
  
      // Drag and drop basic ordering
      clone.addEventListener('dragstart', (ev) => {
        ev.dataTransfer.setData('text/plain', id);
        clone.classList.add('dragging');
      });
      clone.addEventListener('dragend', () => {
        clone.classList.remove('dragging');
        // After drag end, save order
        saveOrderFromDOM();
      });
  
      // Append and optionally save
      main.appendChild(clone);
  
      // If creating new note, focus textarea
      if (!data.id) {
        contentEl.focus();
      }
  
      if (save) saveNotes();
      updateStats();
      return clone;
    }
  
    // Render markdown preview
    function renderPreview(container, text) {
      try {
        container.innerHTML = marked.parse(text || '');
      } catch (e) {
        container.textContent = text;
      }
    }
  
    // Add new note
    addBtn.addEventListener('click', () => {
      createNoteElement({}, true);
    });
  
    // Search and filter
    function applyFilters() {
      const term = searchInput.value.trim().toLowerCase();
      const color = filterColor.value;
      document.querySelectorAll('.note').forEach(node => {
        const title = node.querySelector('.title').value.toLowerCase();
        const content = node.querySelector('.content').value.toLowerCase();
        const tags = node.querySelector('.tags').value.toLowerCase();
        const matchesTerm = !term || title.includes(term) || content.includes(term) || tags.includes(term);
        const matchesColor = !color || node.dataset.color === color;
        node.style.display = (matchesTerm && matchesColor) ? '' : 'none';
      });
    }
  
    const debouncedFilter = debounce(applyFilters, 200);
    searchInput.addEventListener('input', debouncedFilter);
    filterColor.addEventListener('change', applyFilters);
  
    // Export notes as JSON
    exportBtn.addEventListener('click', () => {
      const raw = localStorage.getItem(STORAGE_KEY) || '[]';
      const blob = new Blob([raw], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `notes-backup-${new Date().toISOString().slice(0,19).replace(/[:T]/g,'-')}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });
  
    // Import notes from JSON
    importFile.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!Array.isArray(parsed)) throw new Error('Invalid format');
          // Normalize and save
          const normalized = parsed.map((n, idx) => ({
            id: n.id || uid(),
            title: n.title || '',
            content: n.content || '',
            color: n.color || 'white',
            pinned: !!n.pinned,
            tags: Array.isArray(n.tags) ? n.tags : (typeof n.tags === 'string' ? n.tags.split(',').map(t=>t.trim()).filter(Boolean) : []),
            order: n.order || idx,
            updated: n.updated || new Date().toISOString()
          }));
          localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
          loadNotes();
          alert('Import successful');
        } catch (err) {
          alert('Failed to import: invalid file');
          console.error(err);
        }
      };
      reader.readAsText(file);
      // reset input
      e.target.value = '';
    });
  
    // Clear all notes
    clearAllBtn.addEventListener('click', () => {
      if (!confirm('Delete all notes permanently?')) return;
      localStorage.removeItem(STORAGE_KEY);
      loadNotes();
    });
  
    // Save order after drag-and-drop by reading DOM order
    function saveOrderFromDOM() {
      document.querySelectorAll('.note').forEach((node, idx) => {
        node.dataset.order = idx;
      });
      saveNotes();
    }
  
    // When pin toggled, move pinned notes to top
    function reorderAfterPin() {
      const notes = Array.from(document.querySelectorAll('.note'));
      notes.sort((a,b) => {
        const ap = a.classList.contains('pinned') ? 0 : 1;
        const bp = b.classList.contains('pinned') ? 0 : 1;
        if (ap !== bp) return ap - bp;
        return (Number(a.dataset.order || 0) - Number(b.dataset.order || 0));
      });
      notes.forEach(n => main.appendChild(n));
      saveOrderFromDOM();
    }
  
    // Update stats
    function updateStats() {
      const all = document.querySelectorAll('.note').length;
      const pinned = document.querySelectorAll('.note.pinned').length;
      countAll.textContent = all;
      countPinned.textContent = pinned;
    }
  
    // Initial load
    loadNotes();
  
    // Accessibility: keyboard shortcut to add note (Ctrl+N or Cmd+N)
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        createNoteElement({}, true);
      }
    });
  
    // Allow dropping to reorder
    main.addEventListener('dragover', (ev) => {
      ev.preventDefault();
      const dragging = document.querySelector('.dragging');
      const after = getDragAfterElement(main, ev.clientY);
      if (!dragging) return;
      if (after == null) main.appendChild(dragging);
      else main.insertBefore(dragging, after);
    });
  
    function getDragAfterElement(container, y) {
      const draggableElements = [...container.querySelectorAll('.note:not(.dragging)')];
      return draggableElements.reduce((closest, child) => {
        const box = child.getBoundingClientRect();
        const offset = y - box.top - box.height / 2;
        if (offset < 0 && offset > closest.offset) {
          return { offset: offset, element: child };
        } else {
          return closest;
        }
      }, { offset: Number.NEGATIVE_INFINITY }).element;
    }
  
    // Keep UI in sync when storage changes in another tab
    window.addEventListener('storage', (e) => {
      if (e.key === STORAGE_KEY) loadNotes();
    });
  
  })();
  