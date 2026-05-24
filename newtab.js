// 1. Core State: Holds your dashboard sections and links
let workspaceData = [];
let scheduleData = [];
let dailyProgress = { date: '', completed: [] };

const StorageAPI = {
  get: (keys, callback) => {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(keys, callback);
    } else {
      const data = localStorage.getItem('workspaceData');
      callback({ workspaceData: data ? JSON.parse(data) : null });
    }
  },
  set: (data, callback) => {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set(data, callback);
    } else {
      if (data.workspaceData) localStorage.setItem('workspaceData', JSON.stringify(data.workspaceData));
      if (callback) callback();
    }
  }
};

// Time Helper for IST
function getISTDateString() {
  const date = new Date();
  const istString = date.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
  const istDate = new Date(istString);
  return `${istDate.getFullYear()}-${String(istDate.getMonth() + 1).padStart(2, '0')}-${String(istDate.getDate()).padStart(2, '0')}`;
}

function checkAndResetDailyProgress() {
  const currentISTDate = getISTDateString();
  if (dailyProgress.date !== currentISTDate) {
    dailyProgress.date = currentISTDate;
    dailyProgress.completed = [];
    syncAndRefreshSchedule(); // Save the reset state
  }
}

function getISTTimeString() {
  const date = new Date();
  const istString = date.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
  const istDate = new Date(istString);
  return `${String(istDate.getHours()).padStart(2, '0')}:${String(istDate.getMinutes()).padStart(2, '0')}`;
}

let modalOverlay, sectionNameInput, cancelSectionBtn, confirmSectionBtn;
let linkModalOverlay, linkNameInput, linkUrlInput, linkImportantInput, cancelLinkBtn, confirmLinkBtn;
let draggedItem = null;
let targetSectionIndexForLink = null;

// Clock function
function updateClock() {
  const clockEl = document.getElementById('clockDisplay');
  if (!clockEl) return;
  const now = new Date();
  const options = { weekday: 'long', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' };
  clockEl.innerText = now.toLocaleDateString('en-US', options);
}

// 2. Initialization: Runs immediately when the New Tab page loads
document.addEventListener('DOMContentLoaded', () => {
  setInterval(updateClock, 1000);
  updateClock();

  modalOverlay = document.getElementById('sectionModal');
  sectionNameInput = document.getElementById('sectionNameInput');
  cancelSectionBtn = document.getElementById('cancelSectionBtn');
  confirmSectionBtn = document.getElementById('confirmSectionBtn');

  linkModalOverlay = document.getElementById('linkModal');
  linkNameInput = document.getElementById('linkNameInput');
  linkUrlInput = document.getElementById('linkUrlInput');
  linkImportantInput = document.getElementById('linkImportantInput');
  cancelLinkBtn = document.getElementById('cancelLinkBtn');
  confirmLinkBtn = document.getElementById('confirmLinkBtn');

  // Load saved workspace layout from free local Chrome storage
  StorageAPI.get(['workspaceData', 'scheduleData', 'dailyProgress'], (result) => {
    if (result.workspaceData && result.workspaceData.length > 0) {
      workspaceData = result.workspaceData;
    } else {
      // Default template if the user has a completely blank slate
      workspaceData = [
        { 
          id: 'sec_default_1', 
          title: '⚡ Quick Links', 
          links: [{ name: 'GitHub', url: 'https://github.com' }] 
        },
        { 
          id: 'sec_default_2', 
          title: '📚 Reading List', 
          links: [{ name: 'Hacker News', url: 'https://news.ycombinator.com' }] 
        }
      ];
    }
    
    if (result.scheduleData) scheduleData = result.scheduleData;
    if (result.dailyProgress) dailyProgress = result.dailyProgress;

    checkAndResetDailyProgress();

    // Render the initial UI layout
    renderDashboard();
    renderSchedule();
  });

  // Attach a click event listener directly to the main header button
  const addSectionBtn = document.getElementById('addSectionBtn');
  if (addSectionBtn) {
    addSectionBtn.addEventListener('click', openAddSectionModal);
  }

  if (cancelSectionBtn) cancelSectionBtn.addEventListener('click', closeAddSectionModal);
  if (confirmSectionBtn) confirmSectionBtn.addEventListener('click', confirmAddSection);
  if (sectionNameInput) {
    sectionNameInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') confirmAddSection();
    });
  }
  if (modalOverlay) {
    modalOverlay.addEventListener('click', (e) => {
      if (e.target === modalOverlay) closeAddSectionModal();
    });
  }

  if (cancelLinkBtn) cancelLinkBtn.addEventListener('click', closeAddLinkModal);
  if (confirmLinkBtn) confirmLinkBtn.addEventListener('click', confirmAddLink);
  const submitLinkOnEnter = (e) => { if (e.key === 'Enter') confirmAddLink(); };
  if (linkNameInput) linkNameInput.addEventListener('keypress', submitLinkOnEnter);
  if (linkUrlInput) linkUrlInput.addEventListener('keypress', submitLinkOnEnter);
  if (linkModalOverlay) {
    linkModalOverlay.addEventListener('click', (e) => {
      if (e.target === linkModalOverlay) closeAddLinkModal();
    });
  }

  // Tab Navigation Setup
  const tabWorkspace = document.getElementById('tabWorkspace');
  const tabSchedule = document.getElementById('tabSchedule');
  const workspaceView = document.getElementById('workspaceView');
  const scheduleView = document.getElementById('scheduleView');

  if (tabWorkspace && tabSchedule) {
    tabWorkspace.addEventListener('click', () => {
      tabWorkspace.classList.add('active');
      tabSchedule.classList.remove('active');
      workspaceView.style.display = 'block';
      scheduleView.style.display = 'none';
    });

    tabSchedule.addEventListener('click', () => {
      tabSchedule.classList.add('active');
      tabWorkspace.classList.remove('active');
      scheduleView.style.display = 'block';
      workspaceView.style.display = 'none';
      checkAndResetDailyProgress(); // Safety check when tab is opened
      renderSchedule();
    });
  }

  // Schedule Add Setup
  const scheduleAddForm = document.getElementById('scheduleAddForm');
  if (scheduleAddForm) {
    scheduleAddForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const timeInput = document.getElementById('scheduleTimeInput').value;
      const taskInput = document.getElementById('scheduleTaskInput').value.trim();
      
      if (timeInput && taskInput) {
        scheduleData.push({
          id: 'sched_' + Date.now(),
          time: timeInput,
          task: taskInput
        });
        
        // Sort by time
        scheduleData.sort((a, b) => a.time.localeCompare(b.time));
        
        document.getElementById('scheduleTaskInput').value = '';
        syncAndRefreshSchedule();
        renderDashboard(); // Update upcoming tasks widget
      }
    });
  }
});

// 3. Render Engine: Clears the dashboard and builds it fresh from your data array
function renderDashboard() {
  const container = document.getElementById('boardContainer');
  if (!container) return;
  
  // Wipe the old HTML structure clean before redrawing
  container.innerHTML = ''; 

  // --- Inject Upcoming Schedule Widget ---
  const currentISTTime = getISTTimeString();
  // Filter for uncompleted tasks that are today and time >= current time
  // Wait, all tasks are for today. We just check if not completed and time > current.
  // Actually, let's just show top 3 uncompleted tasks. If they are in the past, maybe they still need to be done.
  // Or strictly upcoming by time:
  let upcomingTasks = scheduleData.filter(t => !dailyProgress.completed.includes(t.id) && t.time >= currentISTTime);
  
  // If no future tasks, just show the next uncompleted ones regardless of time (maybe missed ones)
  if (upcomingTasks.length === 0) {
    upcomingTasks = scheduleData.filter(t => !dailyProgress.completed.includes(t.id));
  }
  
  const upcomingWidget = document.createElement('div');
  upcomingWidget.className = 'board';
  upcomingWidget.style.borderTop = '3px solid var(--accent)';
  
  let upcomingHtml = `
    <div class="board-header">
      <span class="board-title" style="color: var(--accent);"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align: -2px; margin-right: 4px;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg> Upcoming Schedule</span>
    </div>
    <div class="links-list" style="pointer-events: none;">
  `;

  if (upcomingTasks.length > 0) {
    upcomingTasks.slice(0, 3).forEach(task => {
      upcomingHtml += `
        <div class="bookmark-item" style="padding: 6px 10px; cursor: default; background: rgba(28, 33, 40, 0.5);">
          <div style="display: flex; gap: 10px; align-items: center;">
            <span style="font-family: monospace; color: var(--accent); font-size: 13px;">${task.time}</span>
            <span style="color: var(--text); font-size: 13px; text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">${task.task}</span>
          </div>
        </div>
      `;
    });
  } else {
    upcomingHtml += `<div style="color: #4b5563; font-size: 12px; text-align: center; padding: 15px 0;">All done for today!</div>`;
  }
  
  upcomingHtml += `</div>`;
  upcomingWidget.innerHTML = upcomingHtml;
  container.appendChild(upcomingWidget);
  // ------------------------------------

  // Loop through your data matrix and generate HTML blocks dynamically
  workspaceData.forEach((section, sIndex) => {
    const board = document.createElement('div');
    board.className = 'board';
    board.setAttribute('data-id', section.id);
    
    board.innerHTML = `
      <div class="board-header">
        <span class="board-title">${section.title}</span>
        <div style="display: flex; gap: 8px;">
          <button class="btn-add-link" data-index="${sIndex}">+ Link</button>
          <button class="btn-delete-section" data-index="${sIndex}" style="background: #ef4444; color: white; padding: 4px 8px; font-size: 11px;">✕</button>
        </div>
      </div>
      <div class="links-list"></div>
    `;

    const linksList = board.querySelector('.links-list');
    
    // Inject individual link tags into this specific column block
    if (section.links && section.links.length > 0) {
      section.links.forEach((link, lIndex) => {
        const item = document.createElement('div');
        item.className = 'bookmark-item';
        item.draggable = true;
        
        if (link.important) {
          item.style.borderLeft = '3px solid #eab308';
          item.style.background = 'rgba(234, 179, 8, 0.05)';
          item.innerHTML = `<a href="${link.url}" target="_blank" draggable="false" style="color: #fde047;">★ ${link.name}</a>`;
        } else {
          item.innerHTML = `<a href="${link.url}" target="_blank" draggable="false">${link.name}</a>`;
        }
        
        // Drag events for items
        item.addEventListener('dragstart', function(e) {
          draggedItem = this;
          setTimeout(() => this.classList.add('dragging'), 0);
          e.dataTransfer.effectAllowed = 'move';
        });
        
        item.addEventListener('dragend', function() {
          this.classList.remove('dragging');
          draggedItem = null;
        });

        linksList.appendChild(item);
      });
    } else {
      // Placeholder layout state so the board doesn't look completely empty
      const emptyNotice = document.createElement('div');
      emptyNotice.style.cssText = 'color: #4b5563; font-size: 12px; text-align: center; padding: 15px 0; border: 1px dashed #232329; border-radius: 6px;';
      emptyNotice.innerText = 'Empty Section';
      linksList.appendChild(emptyNotice);
    }

    // Drag events for the list container
    linksList.addEventListener('dragover', e => {
      e.preventDefault();
      const draggingItem = document.querySelector('.dragging');
      if (!draggingItem) return;

      const afterElement = getDragAfterElement(linksList, e.clientY);
      // Remove empty notice if dragging into it
      const emptyNotice = linksList.querySelector('div[style*="dashed"]');
      if (emptyNotice) emptyNotice.remove();

      if (afterElement == null) {
        linksList.appendChild(draggingItem);
      } else {
        linksList.insertBefore(draggingItem, afterElement);
      }
    });

    linksList.addEventListener('drop', e => {
      e.preventDefault();
      if (!draggedItem) return;
      rebuildDataFromDOM();
    });

    // Connect functional event utility triggers directly onto the newly drawn buttons
    board.querySelector('.btn-add-link').addEventListener('click', () => {
      addNewLinkToSection(sIndex);
    });

    board.querySelector('.btn-delete-section').addEventListener('click', () => {
      deleteSection(sIndex);
    });

    container.appendChild(board);
  });
}

// 4. Action: Add a completely new custom section card
function openAddSectionModal() {
  if (sectionNameInput) sectionNameInput.value = '';
  if (modalOverlay) modalOverlay.classList.add('active');
  setTimeout(() => { if (sectionNameInput) sectionNameInput.focus(); }, 100);
}

function closeAddSectionModal() {
  if (modalOverlay) modalOverlay.classList.remove('active');
}

function confirmAddSection() {
  if (!sectionNameInput) return;
  const title = sectionNameInput.value.trim();
  
  if (!title) {
    sectionNameInput.style.borderColor = '#ef4444';
    setTimeout(() => { if (sectionNameInput) sectionNameInput.style.borderColor = ''; }, 500);
    return;
  }

  // Append new item configuration structure into data tree tracking state
  workspaceData.push({
    id: 'sec_' + Date.now(), // Generate unique safe timestamps id
    title: title,
    links: []
  });

  closeAddSectionModal();
  // Save the updated state and force an interface update refresh
  syncAndRefresh();
}

// 5. Action: Add link items inside an explicitly targeted section box index
function addNewLinkToSection(sectionIndex) {
  targetSectionIndexForLink = sectionIndex;
  if (linkNameInput) linkNameInput.value = '';
  if (linkUrlInput) linkUrlInput.value = '';
  if (linkImportantInput) linkImportantInput.checked = false;
  if (linkModalOverlay) linkModalOverlay.classList.add('active');
  setTimeout(() => { if (linkNameInput) linkNameInput.focus(); }, 100);
}

function closeAddLinkModal() {
  if (linkModalOverlay) linkModalOverlay.classList.remove('active');
  targetSectionIndexForLink = null;
}

function confirmAddLink() {
  if (targetSectionIndexForLink === null) return;
  if (!linkNameInput || !linkUrlInput) return;

  const name = linkNameInput.value.trim();
  let url = linkUrlInput.value.trim();

  let hasError = false;
  if (!name) {
    linkNameInput.style.borderColor = '#ef4444';
    setTimeout(() => { linkNameInput.style.borderColor = ''; }, 500);
    hasError = true;
  }
  if (!url) {
    linkUrlInput.style.borderColor = '#ef4444';
    setTimeout(() => { linkUrlInput.style.borderColor = ''; }, 500);
    hasError = true;
  }

  if (hasError) return;

  if (!/^https?:\/\//i.test(url)) {
    url = 'https://' + url;
  }

  const isImportant = linkImportantInput ? linkImportantInput.checked : false;

  workspaceData[targetSectionIndexForLink].links.push({ 
    name: name, 
    url: url,
    important: isImportant
  });
  
  closeAddLinkModal();
  syncAndRefresh();
}

// 6. Action: Delete an entire section card
function deleteSection(sectionIndex) {
  if (confirm(`Are you sure you want to delete "${workspaceData[sectionIndex].title}"?`)) {
    workspaceData.splice(sectionIndex, 1);
    syncAndRefresh();
  }
}

// 7. Storage Engine: Securely saves state to local disk and refreshes the viewport layout
function syncAndRefresh() {
  StorageAPI.set({ workspaceData: workspaceData }, () => {
    console.log('Workspace synchronized successfully.');
    renderDashboard(); // <--- This forces the browser window to instantly update your view!
  });
}

function syncAndRefreshSchedule() {
  StorageAPI.set({ scheduleData: scheduleData, dailyProgress: dailyProgress }, () => {
    renderSchedule();
  });
}

function deleteScheduleTask(id) {
  scheduleData = scheduleData.filter(t => t.id !== id);
  // Also remove from completed if it was there
  dailyProgress.completed = dailyProgress.completed.filter(taskId => taskId !== id);
  syncAndRefreshSchedule();
  renderDashboard(); // Update widget
}

function toggleScheduleTask(id) {
  if (dailyProgress.completed.includes(id)) {
    dailyProgress.completed = dailyProgress.completed.filter(taskId => taskId !== id);
  } else {
    dailyProgress.completed.push(id);
  }
  syncAndRefreshSchedule();
  renderDashboard(); // Update widget
}

function renderSchedule() {
  const list = document.getElementById('scheduleList');
  if (!list) return;
  
  list.innerHTML = '';
  
  if (scheduleData.length === 0) {
    list.innerHTML = `<div style="text-align: center; color: var(--text-muted); padding: 30px;">Your schedule is empty. Add a task above to get started!</div>`;
    return;
  }
  
  scheduleData.forEach(task => {
    const isCompleted = dailyProgress.completed.includes(task.id);
    const item = document.createElement('div');
    item.className = `schedule-item ${isCompleted ? 'completed' : ''}`;
    
    item.innerHTML = `
      <input type="checkbox" class="schedule-checkbox" ${isCompleted ? 'checked' : ''} />
      <span class="schedule-time">${task.time}</span>
      <span class="schedule-text">${task.task}</span>
      <button class="btn-delete-task" title="Delete Task">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
      </button>
    `;
    
    const checkbox = item.querySelector('.schedule-checkbox');
    checkbox.addEventListener('change', () => toggleScheduleTask(task.id));
    
    const deleteBtn = item.querySelector('.btn-delete-task');
    deleteBtn.addEventListener('click', () => deleteScheduleTask(task.id));
    
    list.appendChild(item);
  });
}

// Drag and Drop utility functions
function getDragAfterElement(container, y) {
  const draggableElements = [...container.querySelectorAll('.bookmark-item:not(.dragging)')];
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

function rebuildDataFromDOM() {
  const newWorkspaceData = [];
  document.querySelectorAll('.board').forEach(board => {
    const id = board.getAttribute('data-id');
    const title = board.querySelector('.board-title').innerText;
    const links = [];
    board.querySelectorAll('.bookmark-item a').forEach(a => {
      let name = a.innerText;
      let important = false;
      if (name.startsWith('★ ')) {
        important = true;
        name = name.substring(2);
      }
      links.push({
        name: name,
        url: a.getAttribute('href'),
        important: important
      });
    });
    newWorkspaceData.push({ id, title, links });
  });
  workspaceData = newWorkspaceData;
  syncAndRefresh();
}
