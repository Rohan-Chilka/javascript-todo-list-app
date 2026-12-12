/**
 * TaskFlow — To-Do List Web Application
 * Handles client-side state management, CRUD operations, localStorage persistence,
 * filtering, dynamic DOM rendering, and event delegation.
 */

(() => {
  "use strict";

  /* ========================================================================
     1. Constants & Application State
     ======================================================================== */

  const STORAGE_KEY = "taskflow_tasks_v1";

  const FILTER_LABELS = {
    all: "All Tasks",
    active: "Active Tasks",
    completed: "Completed Tasks"
  };

  /**
   * Central in-memory application state.
   * Each task object: { id: string, text: string, completed: boolean, createdAt: string, updatedAt: string | null }
   */
  const state = {
    tasks: [],
    currentFilter: "all",
    editingTaskId: null,
    pendingDelete: null // { type: 'single', id: string } | { type: 'clear-completed' } | null
  };

  /* ========================================================================
     2. DOM Element References
     ======================================================================== */

  const dom = {
    // Sidebar & Mobile Drawer
    sidebar: document.getElementById("sidebar"),
    sidebarBackdrop: document.getElementById("sidebar-backdrop"),
    menuToggleBtn: document.getElementById("menu-toggle-btn"),
    sidebarCloseBtn: document.getElementById("sidebar-close-btn"),
    sidebarFilterList: document.getElementById("sidebar-filter-list"),
    clearCompletedBtn: document.getElementById("clear-completed-btn"),

    // Header & Progress
    currentDate: document.getElementById("current-date"),
    progressPercent: document.getElementById("progress-percent"),
    progressBarTrack: document.getElementById("progress-bar-track"),
    progressFill: document.getElementById("progress-fill"),
    progressCaption: document.getElementById("progress-caption"),

    // Statistics
    statTotal: document.getElementById("stat-total"),
    statActive: document.getElementById("stat-active"),
    statCompleted: document.getElementById("stat-completed"),
    navCountAll: document.getElementById("nav-count-all"),
    navCountActive: document.getElementById("nav-count-active"),
    navCountCompleted: document.getElementById("nav-count-completed"),

    // Composer Form
    taskForm: document.getElementById("task-form"),
    taskInput: document.getElementById("task-input"),
    inputError: document.getElementById("input-error"),

    // Task List & Filters
    currentFilterHeading: document.getElementById("current-filter-heading"),
    visibleCount: document.getElementById("visible-count"),
    filterTabs: document.getElementById("filter-tabs"),
    taskList: document.getElementById("task-list"),
    emptyState: document.getElementById("empty-state"),
    emptyTitle: document.getElementById("empty-title"),
    emptySubtitle: document.getElementById("empty-subtitle"),

    // Confirmation Modal
    confirmModal: document.getElementById("confirm-modal"),
    modalTitle: document.getElementById("modal-title"),
    modalDescription: document.getElementById("modal-description"),
    modalCancelBtn: document.getElementById("modal-cancel-btn"),
    modalConfirmBtn: document.getElementById("modal-confirm-btn"),

    // Feedback Toasts
    toastContainer: document.getElementById("toast-container")
  };

  /* ========================================================================
     3. Utility & LocalStorage Helpers
     ======================================================================== */

  /**
   * Generate a unique task ID.
   * Uses crypto.randomUUID when available, with a timestamp/random fallback.
   * @returns {string}
   */
  function generateTaskId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `task_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  }

  /**
   * Load tasks array safely from window.localStorage.
   * Validates structure so malformed storage entries never crash the app.
   * @returns {Array<Object>}
   */
  function loadTasksFromStorage() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];

      return parsed
        .filter((item) => item && typeof item.id === "string" && typeof item.text === "string")
        .map((item) => ({
          id: item.id,
          text: item.text,
          completed: Boolean(item.completed),
          createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
          updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : null
        }));
    } catch (error) {
      console.error("Failed to read tasks from localStorage:", error);
      return [];
    }
  }

  /**
   * Persist current tasks array to window.localStorage.
   */
  function saveTasksToStorage() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.tasks));
    } catch (error) {
      console.error("Failed to save tasks to localStorage:", error);
      showToast("Unable to save changes to browser storage.", "danger");
    }
  }

  /**
   * Format an ISO timestamp into a clean human-readable label.
   * @param {string} isoString
   * @returns {string}
   */
  function formatTimestamp(isoString) {
    try {
      const date = new Date(isoString);
      if (Number.isNaN(date.getTime())) return "Just now";
      return date.toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit"
      });
    } catch {
      return "Just now";
    }
  }

  /**
   * Return the tasks matching the currently selected filter.
   * @returns {Array<Object>}
   */
  function getFilteredTasks() {
    switch (state.currentFilter) {
      case "active":
        return state.tasks.filter((task) => !task.completed);
      case "completed":
        return state.tasks.filter((task) => task.completed);
      case "all":
      default:
        return state.tasks;
    }
  }

  /* ========================================================================
     4. Feedback & Modal Helpers
     ======================================================================== */

  /**
   * Display a temporary toast notification for user feedback.
   * @param {string} message
   * @param {'info' | 'success' | 'warning' | 'danger'} variant
   */
  function showToast(message, variant = "info") {
    // Keep at most 3 toasts on screen for a clean UI
    while (dom.toastContainer.children.length >= 3) {
      dom.toastContainer.firstElementChild.remove();
    }

    const toast = document.createElement("div");
    toast.className = `toast toast-${variant}`;
    toast.setAttribute("role", "status");
    toast.textContent = message;

    dom.toastContainer.appendChild(toast);

    window.setTimeout(() => {
      toast.classList.add("is-hiding");
      window.setTimeout(() => {
        if (toast.parentNode) {
          toast.remove();
        }
      }, 200);
    }, 2600);
  }

  /**
   * Show or clear inline validation message on the Add Task input.
   * @param {string} message
   */
  function setInputError(message) {
    dom.inputError.textContent = message;
    if (message) {
      dom.taskInput.classList.add("is-invalid");
      dom.taskInput.setAttribute("aria-invalid", "true");
    } else {
      dom.taskInput.classList.remove("is-invalid");
      dom.taskInput.removeAttribute("aria-invalid");
    }
  }

  /**
   * Open confirmation dialog before destructive actions.
   * @param {{ type: 'single', id: string } | { type: 'clear-completed' }} action
   * @param {string} title
   * @param {string} description
   * @param {string} confirmLabel
   */
  function openConfirmModal(action, title, description, confirmLabel = "Delete") {
    state.pendingDelete = action;
    dom.modalTitle.textContent = title;
    dom.modalDescription.textContent = description;
    dom.modalConfirmBtn.textContent = confirmLabel;
    dom.confirmModal.hidden = false;
    dom.modalCancelBtn.focus();
  }

  /**
   * Close confirmation dialog and clear pending action.
   */
  function closeConfirmModal() {
    state.pendingDelete = null;
    dom.confirmModal.hidden = true;
  }

  /* ========================================================================
     5. State Mutations (CRUD & Filtering)
     ======================================================================== */

  /**
   * Create a new task and prepend it to the task list.
   * @param {string} rawText
   */
  function addTask(rawText) {
    const trimmed = rawText.trim();
    if (!trimmed) {
      setInputError("Please enter a task description before adding.");
      showToast("Cannot add an empty task.", "warning");
      dom.taskInput.focus();
      return;
    }

    const newTask = {
      id: generateTaskId(),
      text: trimmed,
      completed: false,
      createdAt: new Date().toISOString(),
      updatedAt: null
    };

    state.tasks.unshift(newTask);
    saveTasksToStorage();

    dom.taskInput.value = "";
    setInputError("");

    if (state.currentFilter === "completed") {
      state.currentFilter = "all";
    }

    renderApp();
    showToast("Task added successfully.", "success");
  }

  /**
   * Toggle a task's completed state between active and completed.
   * @param {string} taskId
   */
  function toggleTaskStatus(taskId) {
    const target = state.tasks.find((task) => task.id === taskId);
    if (!target) return;

    target.completed = !target.completed;
    target.updatedAt = new Date().toISOString();
    saveTasksToStorage();
    renderApp();

    showToast(
      target.completed ? "Task marked as completed." : "Task marked as active.",
      "success"
    );
  }

  /**
   * Enter inline editing mode for a specific task.
   * @param {string} taskId
   */
  function startEditingTask(taskId) {
    state.editingTaskId = taskId;
    renderTaskList();

    const editInput = dom.taskList.querySelector(".task-edit-input");
    if (editInput) {
      editInput.focus();
      editInput.setSelectionRange(editInput.value.length, editInput.value.length);
    }
  }

  /**
   * Exit inline editing mode without saving.
   */
  function cancelEditingTask() {
    state.editingTaskId = null;
    renderTaskList();
  }

  /**
   * Save edited task text after validation.
   * @param {string} taskId
   * @param {string} newRawText
   */
  function saveEditedTask(taskId, newRawText) {
    const trimmed = newRawText.trim();
    if (!trimmed) {
      showToast("Task description cannot be empty.", "warning");
      const editInput = dom.taskList.querySelector(".task-edit-input");
      if (editInput) editInput.focus();
      return;
    }

    const target = state.tasks.find((task) => task.id === taskId);
    if (!target) {
      state.editingTaskId = null;
      renderTaskList();
      return;
    }

    const hasChanged = target.text !== trimmed;
    target.text = trimmed;
    if (hasChanged) {
      target.updatedAt = new Date().toISOString();
      saveTasksToStorage();
    }

    state.editingTaskId = null;
    renderApp();
    showToast(hasChanged ? "Task updated." : "No changes made.", hasChanged ? "success" : "info");
  }

  /**
   * Prompt confirmation before deleting a single task.
   * @param {string} taskId
   */
  function requestDeleteTask(taskId) {
    const target = state.tasks.find((task) => task.id === taskId);
    if (!target) return;

    const preview = target.text.length > 60 ? `${target.text.slice(0, 60)}...` : target.text;
    openConfirmModal(
      { type: "single", id: taskId },
      "Delete Task?",
      `Are you sure you want to delete "${preview}"? This action cannot be undone.`,
      "Delete Task"
    );
  }

  /**
   * Prompt confirmation before clearing all completed tasks.
   */
  function requestClearCompleted() {
    const completedCount = state.tasks.filter((task) => task.completed).length;
    if (completedCount === 0) return;

    openConfirmModal(
      { type: "clear-completed" },
      "Clear Completed Tasks?",
      `Remove ${completedCount} completed ${completedCount === 1 ? "task" : "tasks"}? This action cannot be undone.`,
      "Clear All"
    );
  }

  /**
   * Execute the confirmed deletion action.
   */
  function executeConfirmedDelete() {
    if (!state.pendingDelete) return;

    if (state.pendingDelete.type === "single") {
      const { id } = state.pendingDelete;
      state.tasks = state.tasks.filter((task) => task.id !== id);
      if (state.editingTaskId === id) {
        state.editingTaskId = null;
      }
      saveTasksToStorage();
      closeConfirmModal();
      renderApp();
      showToast("Task deleted.", "danger");
      return;
    }

    if (state.pendingDelete.type === "clear-completed") {
      const removedCount = state.tasks.filter((task) => task.completed).length;
      state.tasks = state.tasks.filter((task) => !task.completed);
      if (state.editingTaskId && !state.tasks.some((t) => t.id === state.editingTaskId)) {
        state.editingTaskId = null;
      }
      saveTasksToStorage();
      closeConfirmModal();
      renderApp();
      showToast(
        `Cleared ${removedCount} completed ${removedCount === 1 ? "task" : "tasks"}.`,
        "danger"
      );
    }
  }

  /**
   * Update active filter and immediately refresh UI.
   * @param {'all' | 'active' | 'completed'} nextFilter
   */
  function setFilter(nextFilter) {
    if (!Object.prototype.hasOwnProperty.call(FILTER_LABELS, nextFilter)) return;
    if (state.currentFilter === nextFilter) return;

    state.currentFilter = nextFilter;
    state.editingTaskId = null;
    renderFilterIndicators();
    renderTaskList();
  }

  /* ========================================================================
     6. DOM Rendering Functions
     ======================================================================== */

  /**
   * Synchronize statistics cards, sidebar badges, and completion progress bar.
   */
  function renderStats() {
    const total = state.tasks.length;
    const completed = state.tasks.filter((task) => task.completed).length;
    const active = total - completed;
    const completionRate = total === 0 ? 0 : Math.round((completed / total) * 100);

    dom.statTotal.textContent = String(total);
    dom.statActive.textContent = String(active);
    dom.statCompleted.textContent = String(completed);

    dom.navCountAll.textContent = String(total);
    dom.navCountActive.textContent = String(active);
    dom.navCountCompleted.textContent = String(completed);

    dom.progressPercent.textContent = `${completionRate}%`;
    dom.progressFill.style.width = `${completionRate}%`;
    dom.progressBarTrack.setAttribute("aria-valuenow", String(completionRate));

    if (total === 0) {
      dom.progressCaption.textContent = "No tasks tracked yet";
    } else if (completed === total) {
      dom.progressCaption.textContent = "All tasks completed!";
    } else {
      dom.progressCaption.textContent = `${completed} of ${total} tasks completed`;
    }

    dom.clearCompletedBtn.disabled = completed === 0;
  }

  /**
   * Highlight the active filter in both the sidebar navigation and toolbar tabs.
   */
  function renderFilterIndicators() {
    dom.currentFilterHeading.textContent = FILTER_LABELS[state.currentFilter];

    const syncButtons = (container, selector) => {
      const buttons = container.querySelectorAll(selector);
      buttons.forEach((btn) => {
        const isActive = btn.dataset.filter === state.currentFilter;
        btn.classList.toggle("is-active", isActive);
        btn.setAttribute("aria-pressed", String(isActive));
      });
    };

    syncButtons(dom.sidebarFilterList, ".nav-item");
    syncButtons(dom.filterTabs, ".filter-tab");
  }

  /**
   * Build an SVG icon element safely without using raw user HTML.
   * @param {'edit' | 'delete'} type
   * @returns {SVGSVGElement}
   */
  function createActionIcon(type) {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    if (type === "edit") {
      const path1 = document.createElementNS(svgNS, "path");
      path1.setAttribute("d", "M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7");
      const path2 = document.createElementNS(svgNS, "path");
      path2.setAttribute("d", "M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z");
      svg.append(path1, path2);
    } else {
      const poly = document.createElementNS(svgNS, "polyline");
      poly.setAttribute("points", "3 6 5 6 21 6");
      const path = document.createElementNS(svgNS, "path");
      path.setAttribute("d", "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2");
      svg.append(poly, path);
    }

    return svg;
  }

  /**
   * Create a single task <li> element (normal display or inline edit mode).
   * @param {Object} task
   * @returns {HTMLLIElement}
   */
  function createTaskElement(task) {
    const li = document.createElement("li");
    li.className = `task-item${task.completed ? " is-completed" : ""}`;
    li.dataset.taskId = task.id;

    // Inline Edit Mode
    if (state.editingTaskId === task.id) {
      const editForm = document.createElement("form");
      editForm.className = "task-edit-form";
      editForm.dataset.taskId = task.id;

      const editInput = document.createElement("input");
      editInput.type = "text";
      editInput.className = "task-edit-input";
      editInput.value = task.text;
      editInput.maxLength = 160;
      editInput.setAttribute("aria-label", "Edit task description");

      const editActions = document.createElement("div");
      editActions.className = "edit-actions";

      const saveBtn = document.createElement("button");
      saveBtn.type = "submit";
      saveBtn.className = "btn-save";
      saveBtn.textContent = "Save";

      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "btn-cancel";
      cancelBtn.dataset.action = "cancel-edit";
      cancelBtn.textContent = "Cancel";

      editActions.append(saveBtn, cancelBtn);
      editForm.append(editInput, editActions);
      li.appendChild(editForm);
      return li;
    }

    // Standard Display Mode
    const mainDiv = document.createElement("div");
    mainDiv.className = "task-main";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "task-checkbox";
    checkbox.checked = task.completed;
    checkbox.dataset.action = "toggle";
    checkbox.setAttribute(
      "aria-label",
      `Mark "${task.text}" as ${task.completed ? "active" : "completed"}`
    );

    const bodyDiv = document.createElement("div");
    bodyDiv.className = "task-body";

    const textSpan = document.createElement("span");
    textSpan.className = "task-text";
    textSpan.textContent = task.text;

    const metaDiv = document.createElement("div");
    metaDiv.className = "task-meta";

    const statusBadge = document.createElement("span");
    statusBadge.className = `status-badge ${task.completed ? "is-completed" : "is-active"}`;
    statusBadge.textContent = task.completed ? "Completed" : "Active";

    const timeSpan = document.createElement("span");
    timeSpan.textContent = task.updatedAt
      ? `Updated ${formatTimestamp(task.updatedAt)}`
      : `Added ${formatTimestamp(task.createdAt)}`;

    metaDiv.append(statusBadge, timeSpan);
    bodyDiv.append(textSpan, metaDiv);
    mainDiv.append(checkbox, bodyDiv);

    const actionsDiv = document.createElement("div");
    actionsDiv.className = "task-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "task-action-btn edit-btn";
    editBtn.dataset.action = "edit";
    editBtn.setAttribute("aria-label", `Edit "${task.text}"`);
    editBtn.title = "Edit task";
    editBtn.appendChild(createActionIcon("edit"));

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "task-action-btn delete-btn";
    deleteBtn.dataset.action = "delete";
    deleteBtn.setAttribute("aria-label", `Delete "${task.text}"`);
    deleteBtn.title = "Delete task";
    deleteBtn.appendChild(createActionIcon("delete"));

    actionsDiv.append(editBtn, deleteBtn);
    li.append(mainDiv, actionsDiv);

    return li;
  }

  /**
   * Update the empty state message according to current filter and total task count.
   */
  function updateEmptyState(visibleLength) {
    if (visibleLength > 0) {
      dom.emptyState.hidden = true;
      dom.taskList.hidden = false;
      return;
    }

    dom.taskList.hidden = true;
    dom.emptyState.hidden = false;

    if (state.tasks.length === 0) {
      dom.emptyTitle.textContent = "No tasks yet";
      dom.emptySubtitle.textContent =
        "Add your first task using the input field above to start organizing your day.";
    } else if (state.currentFilter === "active") {
      dom.emptyTitle.textContent = "No active tasks";
      dom.emptySubtitle.textContent =
        "You're all caught up! Every task on your list has been completed.";
    } else if (state.currentFilter === "completed") {
      dom.emptyTitle.textContent = "No completed tasks yet";
      dom.emptySubtitle.textContent =
        "Check off a task when you finish it to see your completed items here.";
    } else {
      dom.emptyTitle.textContent = "No matching tasks";
      dom.emptySubtitle.textContent = "Try switching filters or adding a new task.";
    }
  }

  /**
   * Render the filtered task list into the DOM using a DocumentFragment.
   */
  function renderTaskList() {
    const filteredTasks = getFilteredTasks();
    const count = filteredTasks.length;

    dom.visibleCount.textContent = `${count} ${count === 1 ? "item" : "items"}`;
    dom.taskList.replaceChildren();

    if (count > 0) {
      const fragment = document.createDocumentFragment();
      filteredTasks.forEach((task) => {
        fragment.appendChild(createTaskElement(task));
      });
      dom.taskList.appendChild(fragment);
    }

    updateEmptyState(count);
  }

  /**
   * Re-render statistics, filter indicators, and task list together.
   */
  function renderApp() {
    renderStats();
    renderFilterIndicators();
    renderTaskList();
  }

  /* ========================================================================
     7. Mobile Sidebar Drawer Controls
     ======================================================================== */

  function openMobileSidebar() {
    dom.sidebar.classList.add("is-open");
    dom.sidebarBackdrop.classList.add("is-open");
    dom.menuToggleBtn.setAttribute("aria-expanded", "true");
  }

  function closeMobileSidebar() {
    dom.sidebar.classList.remove("is-open");
    dom.sidebarBackdrop.classList.remove("is-open");
    dom.menuToggleBtn.setAttribute("aria-expanded", "false");
  }

  /* ========================================================================
     8. Event Listeners & Event Delegation
     ======================================================================== */

  function bindEvents() {
    // Form submit: Create new task
    dom.taskForm.addEventListener("submit", (event) => {
      event.preventDefault();
      addTask(dom.taskInput.value);
    });

    // Clear inline validation feedback as soon as user starts typing
    dom.taskInput.addEventListener("input", () => {
      if (dom.inputError.textContent) {
        setInputError("");
      }
    });

    // Event delegation on task list for Edit, Delete, and Cancel Edit buttons
    dom.taskList.addEventListener("click", (event) => {
      const actionBtn = event.target.closest("[data-action]");
      if (!actionBtn) return;

      const taskItem = actionBtn.closest(".task-item");
      if (!taskItem) return;

      const { taskId } = taskItem.dataset;
      const { action } = actionBtn.dataset;

      if (action === "edit") {
        startEditingTask(taskId);
      } else if (action === "delete") {
        requestDeleteTask(taskId);
      } else if (action === "cancel-edit") {
        cancelEditingTask();
      }
    });

    // Event delegation on task list for checkbox completion toggle
    dom.taskList.addEventListener("change", (event) => {
      const checkbox = event.target.closest('.task-checkbox[data-action="toggle"]');
      if (!checkbox) return;

      const taskItem = checkbox.closest(".task-item");
      if (!taskItem) return;

      toggleTaskStatus(taskItem.dataset.taskId);
    });

    // Event delegation on task list for inline edit form submission
    dom.taskList.addEventListener("submit", (event) => {
      const editForm = event.target.closest(".task-edit-form");
      if (!editForm) return;

      event.preventDefault();
      const editInput = editForm.querySelector(".task-edit-input");
      if (!editInput) return;

      saveEditedTask(editForm.dataset.taskId, editInput.value);
    });

    // Allow cancelling inline edit with the Escape key
    dom.taskList.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && state.editingTaskId !== null) {
        event.stopPropagation();
        cancelEditingTask();
      }
    });

    // Event delegation for sidebar filter buttons
    dom.sidebarFilterList.addEventListener("click", (event) => {
      const filterBtn = event.target.closest("[data-filter]");
      if (!filterBtn) return;

      setFilter(filterBtn.dataset.filter);
      closeMobileSidebar();
    });

    // Event delegation for toolbar filter tabs
    dom.filterTabs.addEventListener("click", (event) => {
      const filterTab = event.target.closest("[data-filter]");
      if (!filterTab) return;

      setFilter(filterTab.dataset.filter);
    });

    // Clear Completed button
    dom.clearCompletedBtn.addEventListener("click", () => {
      requestClearCompleted();
      closeMobileSidebar();
    });

    // Confirmation modal events
    dom.modalCancelBtn.addEventListener("click", closeConfirmModal);
    dom.modalConfirmBtn.addEventListener("click", executeConfirmedDelete);
    dom.confirmModal.addEventListener("click", (event) => {
      if (event.target === dom.confirmModal) {
        closeConfirmModal();
      }
    });

    // Mobile drawer controls
    dom.menuToggleBtn.addEventListener("click", openMobileSidebar);
    dom.sidebarCloseBtn.addEventListener("click", closeMobileSidebar);
    dom.sidebarBackdrop.addEventListener("click", closeMobileSidebar);

    // Global Escape handler for modal and mobile drawer
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        if (!dom.confirmModal.hidden) {
          closeConfirmModal();
        } else if (dom.sidebar.classList.contains("is-open")) {
          closeMobileSidebar();
        }
      }
    });
  }

  /* ========================================================================
     9. Application Initialization
     ======================================================================== */

  function renderHeaderDate() {
    const today = new Date();
    dom.currentDate.textContent = today.toLocaleDateString(undefined, {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric"
    });
  }

  function init() {
    renderHeaderDate();
    state.tasks = loadTasksFromStorage();
    bindEvents();
    renderApp();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
