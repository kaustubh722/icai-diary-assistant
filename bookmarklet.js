(function exposeIcaiDiaryBookmarklet(global) {
  "use strict";

  global.icaiDiaryBookmarklet = function icaiDiaryBookmarklet() {
    "use strict";

    const HOST_ID = "icai-diary-assistant";
    const STORAGE_KEY = "icai-diary-assistant-settings-v1";
    const MONTHS = [
      "JANUARY",
      "FEBRUARY",
      "MARCH",
      "APRIL",
      "MAY",
      "JUNE",
      "JULY",
      "AUGUST",
      "SEPTEMBER",
      "OCTOBER",
      "NOVEMBER",
      "DECEMBER",
    ];
    const DEFAULTS = {
      weekdayTask: "Assurance Services",
      weekdaySubtask: "Business Consulting",
      weekendTask: "Weekoff",
      weekendSubtask: "Week Off",
      exceptions: [],
    };

    function findDiaryWindow(candidate, visited) {
      if (!candidate || visited.has(candidate)) return null;
      visited.add(candidate);
      try {
        const normalDate = candidate.document.querySelector("#taskDate");
        const rejectedDate = candidate.document.querySelector("#updatedDate");
        if (
          normalDate?.getClientRects().length ||
          rejectedDate?.getClientRects().length
        ) {
          return candidate;
        }
        for (let index = 0; index < candidate.frames.length; index += 1) {
          const found = findDiaryWindow(candidate.frames[index], visited);
          if (found) return found;
        }
      } catch {
        return null;
      }
      return null;
    }

    const diaryWindow = findDiaryWindow(window, new Set());
    if (!diaryWindow) {
      window.alert(
        "Open the ICAI E-Diary Home or rejected-diary correction page, then click the bookmark again.",
      );
      return;
    }

    const document = diaryWindow.document;
    const previous = document.getElementById(HOST_ID);
    if (previous) {
      previous.shadowRoot
        ?.querySelector('[data-action="close"]')
        ?.focus();
      return;
    }

    const normalize = (value) =>
      String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
    const escapeHtml = (value) =>
      String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
    const delay = (milliseconds) =>
      new Promise((resolve) => diaryWindow.setTimeout(resolve, milliseconds));
    const isVisible = (element) =>
      Boolean(element && element.getClientRects().length);
    const rejectedMode = isVisible(document.querySelector("#updatedDate"));
    const form = rejectedMode
      ? {
          mode: "rejected",
          fortnight: "#editFortnight",
          month: "#editMonth",
          year: "#editYear",
          date: "#updatedDate",
          duration: "#updatedDuration",
          task: "#updatedTask",
          subtaskButton: "#editpage_subtaskbtn",
          subtaskList: "#editpagesubTaskList",
          otherTask: "#editpage_other_task",
          save: "#submitEditPagetaskData",
          tableBody: "#editTaskPageFortnightTable",
          finalSubmit: "#submitFortnightEditData",
        }
      : {
          mode: "normal",
          fortnight: "#taskFortnight",
          month: "#taskMonth",
          year: "#taskYear",
          date: "#taskDate",
          duration: "#taskDuration",
          task: "#taskName",
          subtaskButton: "#openSubTasks",
          subtaskList: "#subTaskList",
          otherTask: "#other_task",
          save: null,
          tableBody: null,
          finalSubmit: null,
        };
    const memberComment = rejectedMode
      ? document.querySelector("#memberComments")?.textContent
          ?.replace(/\s+/g, " ")
          .trim() ?? ""
      : "";
    const modeCopy = rejectedMode
      ? {
          eyebrow: "ICAI · rejected diary correction",
          settings:
            "Rebuild the rejected fortnight below. Entries are saved as revised rows, but final resubmission stays manual.",
          preview:
            "Existing mismatches are left untouched. This assistant never clicks the final Submit button.",
          confirm:
            "This saves revised rows only. It does not resubmit the rejected fortnight.",
          success: "Final resubmission not submitted.",
        }
      : {
          eyebrow: "ICAI · private browser helper",
          settings:
            "Set the usual full-day work once. Nothing is saved to ICAI until you review the exact dates.",
          preview:
            "Existing mismatches are left untouched. Future dates and fortnight submission are outside this assistant.",
          confirm: "This does not submit the fortnight.",
          success: "Fortnight not submitted.",
        };
    const formatDate = (date) =>
      [
        String(date.getDate()).padStart(2, "0"),
        String(date.getMonth() + 1).padStart(2, "0"),
        date.getFullYear(),
      ].join("/");
    const toIsoDate = (displayDate) => {
      const [day, month, year] = displayDate.split("/");
      return `${year}-${month}-${day}`;
    };
    const fromIsoDate = (isoDate) => {
      const [year, month, day] = isoDate.split("-");
      return `${day}/${month}/${year}`;
    };

    function readSettings() {
      try {
        const saved = JSON.parse(
          diaryWindow.localStorage.getItem(STORAGE_KEY) || "null",
        );
        return {
          ...DEFAULTS,
          ...(saved && typeof saved === "object" ? saved : {}),
          exceptions: Array.isArray(saved?.exceptions)
            ? saved.exceptions
            : [],
        };
      } catch {
        return { ...DEFAULTS, exceptions: [] };
      }
    }

    function writeSettings(settings) {
      try {
        diaryWindow.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify(settings),
        );
      } catch {
        throw new Error(
          "This browser blocked local settings. Diary entries were not changed.",
        );
      }
    }

    function taskOptions() {
      const select = document.querySelector(form.task);
      return Array.from(select?.options ?? [])
        .map((option) => ({
          label: option.textContent.replace(/\s+/g, " ").trim(),
          value: option.value,
        }))
        .filter((option) => option.value && option.label);
    }

    function subtaskOptions(settings) {
      const configured = [
        DEFAULTS.weekdaySubtask,
        DEFAULTS.weekendSubtask,
        settings.weekdaySubtask,
        settings.weekendSubtask,
        ...settings.exceptions.map((entry) => entry.subtask),
      ];
      const listed = Array.from(
        document.querySelectorAll(`${form.subtaskList} li`),
      ).map((item) => item.textContent.replace(/\s+/g, " ").trim());
      const unique = new Map();
      for (const label of [...listed, ...configured]) {
        if (!label) continue;
        const key = normalize(label);
        if (!unique.has(key)) unique.set(key, label);
      }
      return Array.from(unique.values()).sort((left, right) =>
        left.localeCompare(right, undefined, { sensitivity: "base" }),
      );
    }

    function parseXml(text, label) {
      const xml = new diaryWindow.DOMParser().parseFromString(
        text,
        "application/xml",
      );
      if (xml.querySelector("parsererror")) {
        throw new Error(`${label} is not valid XML.`);
      }
      return xml;
    }

    function zipEntries(buffer) {
      const view = new DataView(buffer);
      const bytes = new Uint8Array(buffer);
      const decoder = new TextDecoder("utf-8");
      let endOffset = -1;
      const searchStart = Math.max(0, bytes.length - 65557);
      for (let offset = bytes.length - 22; offset >= searchStart; offset -= 1) {
        if (view.getUint32(offset, true) === 0x06054b50) {
          endOffset = offset;
          break;
        }
      }
      if (endOffset < 0) {
        throw new Error("This is not a readable .xlsx file.");
      }
      const count = view.getUint16(endOffset + 10, true);
      const centralSize = view.getUint32(endOffset + 12, true);
      const centralOffset = view.getUint32(endOffset + 16, true);
      if (
        count > 200 ||
        centralSize > 2_000_000 ||
        centralOffset + centralSize > bytes.length
      ) {
        throw new Error("The workbook is too complex for this assistant.");
      }
      const entries = new Map();
      let offset = centralOffset;
      let expandedSize = 0;
      for (let index = 0; index < count; index += 1) {
        if (
          offset + 46 > bytes.length ||
          view.getUint32(offset, true) !== 0x02014b50
        ) {
          throw new Error("The workbook ZIP directory is damaged.");
        }
        const method = view.getUint16(offset + 10, true);
        const compressedSize = view.getUint32(offset + 20, true);
        const uncompressedSize = view.getUint32(offset + 24, true);
        const nameLength = view.getUint16(offset + 28, true);
        const extraLength = view.getUint16(offset + 30, true);
        const commentLength = view.getUint16(offset + 32, true);
        const localOffset = view.getUint32(offset + 42, true);
        const nameStart = offset + 46;
        const nameEnd = nameStart + nameLength;
        if (nameEnd > bytes.length) {
          throw new Error("The workbook contains an invalid ZIP entry.");
        }
        const name = decoder.decode(bytes.slice(nameStart, nameEnd));
        if (name.includes("..") || name.startsWith("/")) {
          throw new Error("The workbook contains an unsafe ZIP path.");
        }
        expandedSize += uncompressedSize;
        if (expandedSize > 10_000_000) {
          throw new Error("The workbook expands beyond the 10 MB safety limit.");
        }
        entries.set(name, {
          method,
          compressedSize,
          uncompressedSize,
          localOffset,
        });
        offset = nameEnd + extraLength + commentLength;
      }
      if (
        Array.from(entries.keys()).some(
          (name) =>
            /vbaProject\.bin$/i.test(name) ||
            name.startsWith("xl/externalLinks/"),
        )
      ) {
        throw new Error("Macros and external workbook links are not accepted.");
      }
      return { entries, bytes, view, actualExpandedSize: 0 };
    }

    async function zipText(zip, name, required = true) {
      const entry = zip.entries.get(name);
      if (!entry) {
        if (!required) return "";
        throw new Error(`The workbook is missing ${name}.`);
      }
      const { view, bytes } = zip;
      const offset = entry.localOffset;
      if (
        offset + 30 > bytes.length ||
        view.getUint32(offset, true) !== 0x04034b50
      ) {
        throw new Error(`The ZIP entry ${name} is damaged.`);
      }
      const nameLength = view.getUint16(offset + 26, true);
      const extraLength = view.getUint16(offset + 28, true);
      const dataStart = offset + 30 + nameLength + extraLength;
      const dataEnd = dataStart + entry.compressedSize;
      if (dataEnd > bytes.length) {
        throw new Error(`The ZIP entry ${name} is incomplete.`);
      }
      const compressed = bytes.slice(dataStart, dataEnd);
      let expanded;
      if (entry.method === 0) {
        expanded = compressed;
      } else if (entry.method === 8) {
        if (typeof diaryWindow.DecompressionStream !== "function") {
          throw new Error(
            "Excel import requires a current Chrome or Edge browser.",
          );
        }
        const stream = new diaryWindow.Blob([compressed])
          .stream()
          .pipeThrough(new diaryWindow.DecompressionStream("deflate-raw"));
        const reader = stream.getReader();
        const chunks = [];
        let entrySize = 0;
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          entrySize += value.byteLength;
          zip.actualExpandedSize += value.byteLength;
          if (entrySize > 10_000_000 || zip.actualExpandedSize > 10_000_000) {
            await reader.cancel();
            throw new Error("The workbook expands beyond the 10 MB safety limit.");
          }
          chunks.push(value);
        }
        expanded = new Uint8Array(entrySize);
        let writeOffset = 0;
        for (const chunk of chunks) {
          expanded.set(chunk, writeOffset);
          writeOffset += chunk.byteLength;
        }
      } else {
        throw new Error(`Unsupported ZIP compression in ${name}.`);
      }
      if (entry.method === 0) {
        zip.actualExpandedSize += expanded.byteLength;
        if (zip.actualExpandedSize > 10_000_000) {
          throw new Error("The workbook expands beyond the 10 MB safety limit.");
        }
      }
      if (expanded.length !== entry.uncompressedSize) {
        throw new Error(`The ZIP entry ${name} failed its size check.`);
      }
      return new TextDecoder("utf-8", { fatal: true }).decode(expanded);
    }

    function workbookSheetPath(workbookXml, relationshipsXml, sheetName) {
      const workbook = parseXml(workbookXml, "Workbook");
      const relationships = parseXml(
        relationshipsXml,
        "Workbook relationships",
      );
      const sheet = Array.from(workbook.getElementsByTagName("sheet")).find(
        (candidate) => normalize(candidate.getAttribute("name")) === normalize(sheetName),
      );
      if (!sheet) {
        throw new Error(`The workbook needs a sheet named "${sheetName}".`);
      }
      const relationshipId =
        sheet.getAttribute("r:id") ||
        sheet.getAttributeNS(
          "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
          "id",
        );
      const relationship = Array.from(
        relationships.getElementsByTagName("Relationship"),
      ).find((candidate) => candidate.getAttribute("Id") === relationshipId);
      const target = relationship?.getAttribute("Target")?.replaceAll("\\", "/");
      if (!target) {
        throw new Error(`The "${sheetName}" sheet relationship is missing.`);
      }
      if (target.startsWith("/")) return target.slice(1);
      return target.startsWith("xl/") ? target : `xl/${target}`;
    }

    function sharedStringValues(xmlText) {
      if (!xmlText) return [];
      const xml = parseXml(xmlText, "Shared strings");
      return Array.from(xml.getElementsByTagName("si")).map((item) =>
        Array.from(item.getElementsByTagName("t"))
          .map((text) => text.textContent)
          .join(""),
      );
    }

    function worksheetCells(xmlText, sharedStrings, label) {
      const xml = parseXml(xmlText, label);
      const cells = new Map();
      for (const cell of Array.from(xml.getElementsByTagName("c"))) {
        const reference = cell.getAttribute("r");
        if (!reference) continue;
        const type = cell.getAttribute("t");
        const formula = cell.getElementsByTagName("f").length > 0;
        const valueElement = cell.getElementsByTagName("v")[0];
        let value = "";
        if (type === "inlineStr") {
          value = Array.from(cell.getElementsByTagName("t"))
            .map((text) => text.textContent)
            .join("");
        } else if (valueElement) {
          value =
            type === "s"
              ? (sharedStrings[Number(valueElement.textContent)] ?? "")
              : valueElement.textContent;
        }
        cells.set(reference, { value: String(value ?? "").trim(), formula });
      }
      return cells;
    }

    async function parseExcelSchedule(file, visiblePeriod) {
      if (!/\.xlsx$/i.test(file.name)) {
        throw new Error("Choose the .xlsx template. .xls and .xlsm are not accepted.");
      }
      if (!file.size || file.size > 2_000_000) {
        throw new Error("The workbook must be smaller than 2 MB.");
      }
      const zip = zipEntries(await file.arrayBuffer());
      const workbookXml = await zipText(zip, "xl/workbook.xml");
      const relationshipsXml = await zipText(
        zip,
        "xl/_rels/workbook.xml.rels",
      );
      const diaryPath = workbookSheetPath(
        workbookXml,
        relationshipsXml,
        "Diary",
      );
      const listsPath = workbookSheetPath(
        workbookXml,
        relationshipsXml,
        "Lists",
      );
      const sharedStrings = sharedStringValues(
        await zipText(zip, "xl/sharedStrings.xml", false),
      );
      const diaryCells = worksheetCells(
        await zipText(zip, diaryPath),
        sharedStrings,
        "Diary sheet",
      );
      const listCells = worksheetCells(
        await zipText(zip, listsPath),
        sharedStrings,
        "Lists sheet",
      );
      if (listCells.get("A1")?.value !== "ICAI_DIARY_TEMPLATE_V1") {
        throw new Error("This is not the supported ICAI diary template.");
      }
      const monthName = diaryCells.get("B3")?.value.toUpperCase() ?? "";
      const year = Number(diaryCells.get("D3")?.value);
      const fortnightText = diaryCells.get("F3")?.value.toUpperCase() ?? "";
      const month = MONTHS.indexOf(monthName) + 1;
      const fortnight = Number((fortnightText.match(/[12]/) ?? [])[0]);
      if (!month || !year || !fortnight) {
        throw new Error("Choose Month, Year, and Fortnight in the workbook.");
      }
      if (
        month !== visiblePeriod.month ||
        year !== visiblePeriod.year ||
        fortnight !== visiblePeriod.fortnight
      ) {
        throw new Error(
          `Workbook is ${monthName} ${fortnightText} ${year}; this ICAI page is ${visiblePeriod.monthName} F${visiblePeriod.fortnight} ${visiblePeriod.year}.`,
        );
      }
      const availableTasks = new Set(
        taskOptions().map((option) => normalize(option.label)),
      );
      const monthEnd = new Date(year, month, 0).getDate();
      const entries = [];
      const byDate = new Map();
      for (let row = 7; row <= 38; row += 1) {
        const dayIndex = Math.floor((row - 7) / 2) + 1;
        const day = fortnight === 1 ? dayIndex : dayIndex + 15;
        const withinFortnight = fortnight === 1 ? dayIndex <= 15 : day <= monthEnd;
        const date =
          withinFortnight
            ? `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
            : "";
        const isFirstSlot = (row - 7) % 2 === 0;
        const durationCell = diaryCells.get(`C${row}`);
        const taskCell = diaryCells.get(`D${row}`);
        const subtaskCell = diaryCells.get(`E${row}`);
        const noteCell = diaryCells.get(`F${row}`);
        const fallbackTask =
          new Date(year, month - 1, day).getDay() % 6 === 0
            ? "Weekoff"
            : "Assurance Services";
        const fallbackSubtask =
          fallbackTask === "Weekoff" ? "Week Off" : "Business Consulting";
        const durationLabel =
          durationCell?.value ||
          (date && isFirstSlot && durationCell?.formula ? "Full Day" : "");
        const task =
          taskCell?.value ||
          (durationLabel && taskCell?.formula ? fallbackTask : "");
        const subtask =
          subtaskCell?.value ||
          (durationLabel && subtaskCell?.formula ? fallbackSubtask : "");
        const otherTask = noteCell?.value ?? "";
        if (!date) {
          if (durationLabel || task || subtask || otherTask) {
            throw new Error(`Row ${row}: remove entries outside this month.`);
          }
          continue;
        }
        if (!durationLabel && !task && !subtask && !otherTask) continue;
        if (!durationLabel || !task || !subtask) {
          throw new Error(`Row ${row}: Duration, Task, and Subtask are required.`);
        }
        const duration =
          normalize(durationLabel) === "full day"
            ? 1
            : normalize(durationLabel) === "half day"
              ? 0.5
              : 0;
        if (!duration) {
          throw new Error(`Row ${row}: Duration must be Full Day or Half Day.`);
        }
        if (!availableTasks.has(normalize(task))) {
          throw new Error(`Row ${row}: Task "${task}" is not available on ICAI.`);
        }
        if (task.length > 120 || subtask.length > 160 || otherTask.length > 250) {
          throw new Error(`Row ${row}: an entry is longer than the safety limit.`);
        }
        const entry = { date, duration, task, subtask, otherTask };
        entries.push(entry);
        const dayEntries = byDate.get(date) ?? [];
        dayEntries.push(entry);
        byDate.set(date, dayEntries);
      }
      const startDay = fortnight === 1 ? 1 : 16;
      const endDay = fortnight === 1 ? 15 : monthEnd;
      for (let day = startDay; day <= endDay; day += 1) {
        const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const dayEntries = byDate.get(date) ?? [];
        const total = dayEntries.reduce(
          (sum, entry) => sum + entry.duration,
          0,
        );
        if (total !== 1) {
          throw new Error(
            `${fromIsoDate(date)} totals ${total || 0} day. Use one Full Day row or two Half Day rows.`,
          );
        }
      }
      return {
        fileName: file.name,
        entries,
        period: { monthName, year, fortnight },
      };
    }

    function readPeriod() {
      const fortnightText =
        document.querySelector(form.fortnight)?.value?.trim() ?? "";
      const monthName =
        document.querySelector(form.month)?.value?.trim().toUpperCase() ?? "";
      const year = Number(document.querySelector(form.year)?.value);
      const month = MONTHS.indexOf(monthName) + 1;
      const fortnight = Number((fortnightText.match(/[12]/) ?? [])[0]);
      if (!month || !year || !fortnight) {
        throw new Error("Could not read the current ICAI fortnight.");
      }
      return { fortnight, month, monthName, year };
    }

    function periodBounds(period) {
      const startDay = period.fortnight === 1 ? 1 : 16;
      const monthEnd = new Date(period.year, period.month, 0).getDate();
      const endDay = period.fortnight === 1 ? 15 : monthEnd;
      return {
        start: new Date(period.year, period.month - 1, startDay),
        end: new Date(period.year, period.month - 1, endDay),
      };
    }

    function readRows() {
      const configuredBody = form.tableBody
        ? document.querySelector(form.tableBody)
        : null;
      const tables = Array.from(document.querySelectorAll("table")).filter(
        isVisible,
      );
      const table =
        configuredBody?.closest("table") ??
        tables.find((candidate) => {
          const headings = Array.from(candidate.querySelectorAll("th")).map(
            (cell) => cell.textContent.replace(/\s+/g, " ").trim(),
          );
          return ["Date", "Duration", "Task", "SubTask"].every((heading) =>
            headings.includes(heading),
          );
        });
      if (!table) return [];
      const headings = Array.from(table.querySelectorAll("th")).map((cell) =>
        normalize(cell.textContent),
      );
      const otherTaskIndex = headings.findIndex((heading) =>
        ["other task", "other task note", "other task details"].includes(
          heading,
        ),
      );
      const rowSource = configuredBody ?? table.querySelector("tbody");
      return Array.from(rowSource?.querySelectorAll("tr") ?? [])
        .filter(isVisible)
        .map((row) => {
          const cells = Array.from(row.querySelectorAll("td")).map((cell) =>
            cell.textContent.replace(/\s+/g, " ").trim(),
          );
          return {
            date: cells[0] ?? "",
            duration: Number(cells[1]),
            task: cells[2] ?? "",
            subtask: cells[3] ?? "",
            otherTask:
              otherTaskIndex >= 0 ? (cells[otherTaskIndex] ?? "") : null,
          };
        })
        .filter((row) => /^\d{2}\/\d{2}\/\d{4}$/.test(row.date));
    }

    function visibleEntryKey(entry) {
      return [
        entry.date,
        Number(entry.duration),
        normalize(entry.task),
        normalize(entry.subtask),
      ].join("|");
    }

    function entriesMatch(candidate, desired) {
      if (
        Number(candidate.duration) !== Number(desired.duration) ||
        normalize(candidate.task) !== normalize(desired.task) ||
        normalize(candidate.subtask) !== normalize(desired.subtask)
      ) {
        return false;
      }
      const desiredNote = normalize(desired.otherTask);
      if (!desiredNote) return true;
      return (
        candidate.otherTask !== null &&
        normalize(candidate.otherTask) === desiredNote
      );
    }

    function buildPlan(settings, period, existingRows, scheduleEntries = null) {
      const bounds = periodBounds(period);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const fillEnd = bounds.end < today ? bounds.end : today;
      const existingByDate = new Map();
      const exceptionsByDate = new Map();

      for (const row of existingRows) {
        const rows = existingByDate.get(row.date) ?? [];
        rows.push(row);
        existingByDate.set(row.date, rows);
      }
      const desiredEntries = scheduleEntries ?? settings.exceptions;
      for (const exception of desiredEntries) {
        const date = fromIsoDate(exception.date);
        const entries = exceptionsByDate.get(date) ?? [];
        entries.push({
          duration: Number(exception.duration),
          task: exception.task,
          subtask: exception.subtask,
          otherTask: exception.otherTask ?? "",
        });
        exceptionsByDate.set(date, entries);
      }
      for (const [date, entries] of exceptionsByDate) {
        const total = entries.reduce(
          (sum, entry) => sum + Number(entry.duration),
          0,
        );
        if (total !== 1) {
          throw new Error(
            `Exceptions for ${date} total ${total} day. They must total exactly 1.`,
          );
        }
      }

      const add = [];
      const already = [];
      const conflicts = [];
      const ignoredExceptions = [];
      for (const date of exceptionsByDate.keys()) {
        const parsed = new Date(
          Number(date.slice(6)),
          Number(date.slice(3, 5)) - 1,
          Number(date.slice(0, 2)),
        );
        if (parsed < bounds.start || parsed > bounds.end) {
          ignoredExceptions.push(date);
        }
      }

      for (
        let cursor = new Date(bounds.start);
        cursor <= fillEnd;
        cursor.setDate(cursor.getDate() + 1)
      ) {
        const date = formatDate(cursor);
        const desired =
          exceptionsByDate.get(date) ??
          [
            cursor.getDay() === 0 || cursor.getDay() === 6
              ? {
                  duration: 1,
                  task: settings.weekendTask,
                  subtask: settings.weekendSubtask,
                  otherTask: "",
                }
              : {
                  duration: 1,
                  task: settings.weekdayTask,
                  subtask: settings.weekdaySubtask,
                  otherTask: "",
                },
          ];
        const current = existingByDate.get(date) ?? [];
        const remaining = [...current];
        const missing = [];

        for (const entry of desired) {
          const matchingIndex = remaining.findIndex(
            (candidate) => entriesMatch(candidate, entry),
          );
          if (matchingIndex >= 0) remaining.splice(matchingIndex, 1);
          else missing.push({ date, ...entry });
        }

        if (!missing.length && !remaining.length) {
          already.push(date);
        } else if (!current.length) {
          add.push(...missing);
        } else if (
          !remaining.length &&
          current.reduce(
            (sum, entry) => sum + Number(entry.duration),
            0,
          ) +
            missing.reduce(
              (sum, entry) => sum + Number(entry.duration),
              0,
            ) <=
            1
        ) {
          add.push(...missing);
        } else {
          conflicts.push({ date, current, desired });
        }
      }

      const futureDates = Math.max(
        0,
        Math.round((bounds.end - fillEnd) / 86400000),
      );
      return { add, already, conflicts, ignoredExceptions, futureDates };
    }

    function trigger(element, eventName) {
      element.dispatchEvent(
        new diaryWindow.Event(eventName, {
          bubbles: true,
          cancelable: true,
        }),
      );
    }

    function setValue(element, value) {
      element.focus();
      element.value = value;
      trigger(element, "input");
      trigger(element, "change");
      element.blur();
    }

    async function waitFor(check, timeout, failureMessage) {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        const result = check();
        if (result) return result;
        await delay(150);
      }
      throw new Error(failureMessage);
    }

    function closeResponseModal() {
      const modal = document.querySelector("#showResponseModal");
      if (!isVisible(modal)) return "";
      const message = modal.textContent.replace(/\s+/g, " ").trim();
      const close = Array.from(modal.querySelectorAll("button")).find(
        (button) =>
          isVisible(button) && normalize(button.textContent) === "close",
      );
      close?.click();
      return message;
    }

    function chooseSelectLabel(select, label, fieldName) {
      const option = Array.from(select.options).find(
        (candidate) => normalize(candidate.textContent) === normalize(label),
      );
      if (!option) {
        throw new Error(`${fieldName} "${label}" is not available in ICAI.`);
      }
      select.value = option.value;
      trigger(select, "input");
      trigger(select, "change");
    }

    function chooseSelectValue(select, value, fieldName) {
      const option = Array.from(select.options).find(
        (candidate) => candidate.value === value,
      );
      if (!option) {
        throw new Error(`${fieldName} "${value}" is not available in ICAI.`);
      }
      select.value = option.value;
      trigger(select, "input");
      trigger(select, "change");
    }

    async function chooseSubtask(entry) {
      const picker = document.querySelector(form.subtaskButton);
      const list = document.querySelector(form.subtaskList);
      if (!picker || !list) {
        throw new Error("ICAI's subtask control could not be found.");
      }

      await waitFor(
        () =>
          picker.disabled ||
          Array.from(list.querySelectorAll("li")).some(
            (item) => normalize(item.textContent) === normalize(entry.subtask),
          ),
        5000,
        `Subtask "${entry.subtask}" did not load.`,
      );

      if (picker.disabled) {
        const automatic = normalize(picker.textContent);
        if (
          ![normalize(entry.task), normalize(entry.subtask)].includes(
            automatic,
          )
        ) {
          throw new Error(
            `ICAI selected unexpected subtask "${picker.textContent.trim()}".`,
          );
        }
        return;
      }

      if (!isVisible(list)) picker.click();
      for (const checked of list.querySelectorAll(
        'input[type="checkbox"]:checked',
      )) {
        checked.click();
      }
      const matches = Array.from(list.querySelectorAll("li")).filter(
        (item) => normalize(item.textContent) === normalize(entry.subtask),
      );
      if (matches.length !== 1) {
        throw new Error(
          `Subtask "${entry.subtask}" matched ${matches.length} ICAI choices.`,
        );
      }
      const checkbox = matches[0].querySelector('input[type="checkbox"]');
      if (!checkbox) throw new Error(`Subtask "${entry.subtask}" has no checkbox.`);
      if (!checkbox.checked) checkbox.click();
      if (isVisible(list)) picker.click();
    }

    async function preflightEntryChoices(entries) {
      const task = document.querySelector(form.task);
      if (!task) throw new Error("ICAI's task control could not be found.");
      const unique = new Map();
      for (const entry of entries) {
        const key = `${normalize(entry.task)}|${normalize(entry.subtask)}`;
        if (!unique.has(key)) unique.set(key, entry);
      }
      for (const entry of unique.values()) {
        chooseSelectLabel(task, entry.task, "Task");
        await chooseSubtask(entry);
      }
    }

    async function saveEntry(entry) {
      closeResponseModal();
      const targetKey = visibleEntryKey(entry);
      const beforeMatches = readRows().filter(
        (row) => visibleEntryKey(row) === targetKey,
      ).length;
      const date = document.querySelector(form.date);
      const duration = document.querySelector(form.duration);
      const task = document.querySelector(form.task);
      const otherTask = document.querySelector(form.otherTask);
      if (!date || !duration || !task || !otherTask) {
        throw new Error("ICAI's diary form has changed. No entry was saved.");
      }

      setValue(date, entry.date);
      chooseSelectValue(duration, String(entry.duration), "Duration");
      chooseSelectLabel(task, entry.task, "Task");
      await chooseSubtask(entry);
      setValue(otherTask, entry.otherTask ?? "");

      const saveButtons = form.save
        ? [document.querySelector(form.save)].filter(
            (button) =>
              isVisible(button) && normalize(button.textContent) === "save",
          )
        : Array.from(document.querySelectorAll("button")).filter(
            (button) =>
              isVisible(button) && normalize(button.textContent) === "save",
          );
      if (saveButtons.length !== 1) {
        throw new Error(
          `Expected one visible ICAI Save button; found ${saveButtons.length}.`,
        );
      }
      const finalSubmit = form.finalSubmit
        ? document.querySelector(form.finalSubmit)
        : null;
      if (
        saveButtons[0] === finalSubmit ||
        saveButtons[0].id === "submitFortnightEditData"
      ) {
        throw new Error("Safety stop: the final Submit button was selected.");
      }
      saveButtons[0].click();

      await waitFor(
        () => isVisible(document.querySelector("#showResponseModal")) ||
          readRows().filter((row) => visibleEntryKey(row) === targetKey).length >
            beforeMatches,
        15000,
        `ICAI did not respond while saving ${entry.date}.`,
      );
      const message = closeResponseModal();
      if (/error|failed|invalid|maximum|future|not allowed/i.test(message)) {
        throw new Error(`ICAI rejected ${entry.date}: ${message}`);
      }
      await waitFor(
        () =>
          readRows().filter((row) => visibleEntryKey(row) === targetKey).length >
          beforeMatches,
        10000,
        `The exact saved row for ${entry.date} could not be verified.`,
      );
    }

    const host = document.createElement("div");
    host.id = HOST_ID;
    host.style.cssText =
      "all:initial;position:fixed;z-index:2147483647;inset:0;pointer-events:none";
    document.documentElement.append(host);
    const root = host.attachShadow({ mode: "open" });
    const options = taskOptions();
    const settings = readSettings();
    const subtasks = subtaskOptions(settings);
    const period = readPeriod();
    const bounds = periodBounds(period);
    const optionHtml = options
      .map(
        (option) =>
          `<option value="${escapeHtml(option.label)}">${escapeHtml(option.label)}</option>`,
      )
      .join("");
    const subtaskOptionHtml = subtasks
      .map(
        (subtask) =>
          `<option value="${escapeHtml(subtask)}">${escapeHtml(subtask)}</option>`,
      )
      .join("");

    root.innerHTML = `
      <style>
        :host { color-scheme: light; }
        * { box-sizing: border-box; }
        .shell {
          --ink: #17242e;
          --paper: #f7f2e7;
          --line: #d5c8af;
          --green: #1f6a56;
          --red: #a44838;
          pointer-events: auto;
          position: fixed;
          top: max(12px, env(safe-area-inset-top));
          right: max(12px, env(safe-area-inset-right));
          width: min(470px, calc(100vw - 24px));
          max-height: calc(100vh - 24px);
          max-height: calc(100dvh - 24px);
          overflow: hidden;
          color: var(--ink);
          background:
            linear-gradient(rgba(31, 106, 86, .035) 1px, transparent 1px),
            var(--paper);
          background-size: 100% 28px;
          border: 1px solid #b9aa8d;
          border-radius: 3px 3px 16px 3px;
          box-shadow: 0 30px 70px rgba(16, 27, 34, .28), 0 3px 0 #1f6a56;
          font: 14px/1.45 Aptos, "Segoe UI", sans-serif;
          animation: arrive .28s ease-out both;
        }
        @keyframes arrive {
          from { opacity: 0; transform: translateY(-8px) rotate(.25deg); }
        }
        .scroll {
          max-height: calc(100vh - 24px);
          max-height: calc(100dvh - 24px);
          overflow: auto;
          overscroll-behavior: contain;
          scrollbar-gutter: stable;
        }
        header {
          position: sticky;
          top: 0;
          z-index: 3;
          display: grid;
          grid-template-columns: 1fr auto;
          gap: 12px;
          padding: 20px 22px 17px;
          color: #f9f3e7;
          background: #17242e;
          border-bottom: 3px double #af9b73;
        }
        .eyebrow {
          margin: 0 0 3px;
          color: #c7d9cf;
          font-size: 10px;
          font-weight: 800;
          letter-spacing: .16em;
          text-transform: uppercase;
        }
        h1, h2 { font-family: "Palatino Linotype", Palatino, serif; }
        h1 { margin: 0; font-size: 25px; font-weight: 600; letter-spacing: -.02em; }
        h2 { margin: 0 0 5px; font-size: 18px; }
        .period { margin-top: 7px; color: #e2d8c6; font-size: 12px; }
        .icon-button {
          width: 34px;
          height: 34px;
          padding: 0;
          color: inherit;
          background: transparent;
          border: 1px solid rgba(255,255,255,.25);
          border-radius: 50%;
          font-size: 20px;
          cursor: pointer;
        }
        main { padding: 20px 22px 22px; }
        .intro {
          margin: 0 0 18px;
          color: #59636a;
          font-size: 13px;
        }
        [hidden] { display: none !important; }
        .mode-switch {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 4px;
          margin: 0 0 14px;
          padding: 4px;
          background: #e8dfcf;
          border: 1px solid #d5c8af;
          border-radius: 5px;
        }
        .mode-button {
          min-height: 38px;
          padding: 8px 10px;
          color: #59636a;
          background: transparent;
          border: 0;
          border-radius: 3px;
          font: 800 12px/1.2 Aptos, "Segoe UI", sans-serif;
          cursor: pointer;
        }
        .mode-button.active {
          color: var(--ink);
          background: #fffdf8;
          box-shadow: 0 1px 4px rgba(23,36,46,.14);
        }
        .excel-panel {
          padding: 15px;
          background: rgba(255,255,255,.56);
          border: 1px solid var(--line);
          border-radius: 10px 3px 10px 3px;
        }
        .excel-panel h3 { margin: 0 0 7px; font-size: 16px; }
        .excel-panel p { margin: 0 0 12px; color: #59636a; font-size: 12px; }
        .template-link {
          display: inline-block;
          margin-bottom: 12px;
          color: var(--green);
          font-size: 12px;
          font-weight: 800;
        }
        .file-picker {
          margin: 0;
          padding: 14px;
          text-align: center;
          color: var(--ink);
          background: #fffdf8;
          border: 1px dashed #9d8e72;
          border-radius: 3px;
          cursor: pointer;
          text-transform: none;
          letter-spacing: normal;
        }
        .file-picker:hover { border-color: var(--green); }
        .file-state {
          min-height: 18px;
          margin-top: 9px;
          color: #59636a;
          font-size: 12px;
          font-weight: 700;
        }
        .rules { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        .rule {
          padding: 14px;
          background: rgba(255,255,255,.56);
          border: 1px solid var(--line);
          border-radius: 10px 3px 10px 3px;
        }
        .rule-tag {
          display: inline-block;
          margin-bottom: 11px;
          padding: 3px 7px;
          color: white;
          background: var(--green);
          border-radius: 2px;
          font-size: 10px;
          font-weight: 800;
          letter-spacing: .12em;
          text-transform: uppercase;
        }
        label {
          display: block;
          margin: 0 0 10px;
          color: #5b625f;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: .04em;
          text-transform: uppercase;
        }
        input, select {
          width: 100%;
          margin-top: 4px;
          padding: 9px 10px;
          color: var(--ink);
          background: #fffdf8;
          border: 1px solid #cbbda3;
          border-radius: 3px;
          font: 13px/1.25 Aptos, "Segoe UI", sans-serif;
          text-transform: none;
          letter-spacing: normal;
          outline: none;
        }
        input:focus, select:focus {
          border-color: var(--green);
          box-shadow: 0 0 0 3px rgba(31,106,86,.12);
        }
        details {
          margin-top: 15px;
          background: rgba(255,255,255,.42);
          border: 1px solid var(--line);
          border-radius: 3px 10px 3px 10px;
        }
        summary {
          padding: 12px 14px;
          font-weight: 800;
          cursor: pointer;
        }
        .exception-form { padding: 2px 14px 14px; }
        .exception-grid {
          display: grid;
          grid-template-columns: 1fr 105px;
          gap: 8px;
        }
        .exception-list { display: grid; gap: 7px; margin-top: 10px; }
        .exception-item {
          display: grid;
          grid-template-columns: 1fr auto;
          gap: 10px;
          align-items: center;
          padding: 9px 10px;
          background: #fffdf8;
          border-left: 3px solid #af9b73;
          font-size: 12px;
        }
        .exception-item button {
          color: var(--red);
          background: transparent;
          border: 0;
          font-weight: 800;
          cursor: pointer;
        }
        button.primary, button.secondary {
          min-height: 43px;
          padding: 10px 14px;
          border-radius: 3px;
          font: 800 13px/1 Aptos, "Segoe UI", sans-serif;
          cursor: pointer;
        }
        button.primary {
          color: white;
          background: var(--green);
          border: 1px solid var(--green);
          box-shadow: 3px 3px 0 #143d34;
        }
        button.secondary {
          color: var(--ink);
          background: transparent;
          border: 1px solid #aa9d85;
        }
        button:disabled { cursor: wait; opacity: .55; }
        .wide { width: 100%; margin-top: 16px; }
        .section { display: none; }
        .section.active { display: block; }
        .metrics {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 7px;
          margin: 14px 0;
        }
        .metric {
          padding: 10px 8px;
          text-align: center;
          background: rgba(255,255,255,.62);
          border: 1px solid var(--line);
        }
        .metric strong {
          display: block;
          font: 600 22px/1 "Palatino Linotype", Palatino, serif;
        }
        .metric span { color: #68716f; font-size: 10px; text-transform: uppercase; }
        .preview-list {
          display: grid;
          gap: 6px;
          max-height: 230px;
          overflow: auto;
          padding-right: 3px;
        }
        .preview-row {
          display: grid;
          grid-template-columns: 88px 1fr;
          gap: 8px;
          padding: 9px 10px;
          background: #fffdf8;
          border: 1px solid #dfd4bf;
          font-size: 12px;
        }
        .preview-row time { color: var(--green); font-weight: 800; }
        .notice {
          margin-top: 10px;
          padding: 10px 11px;
          background: #fff8df;
          border-left: 3px solid #c38b2d;
          font-size: 12px;
        }
        .notice.error { background: #fff0eb; border-color: var(--red); }
        .actions { display: grid; grid-template-columns: 1fr 1.5fr; gap: 9px; margin-top: 16px; }
        .progress-track {
          height: 8px;
          overflow: hidden;
          margin: 18px 0 10px;
          background: #ded5c4;
          border-radius: 8px;
        }
        .progress-bar {
          width: 0;
          height: 100%;
          background: var(--green);
          transition: width .25s ease;
        }
        .log {
          min-height: 80px;
          padding: 12px;
          background: #17242e;
          color: #e9e0d0;
          border-radius: 3px;
          font: 12px/1.55 Consolas, monospace;
          white-space: pre-wrap;
        }
        .status {
          margin-top: 10px;
          padding: 10px;
          text-align: center;
          font-weight: 800;
        }
        .status.success { color: var(--green); }
        .status.error { color: var(--red); }
        @media (max-width: 560px) {
          .shell {
            top: max(6px, env(safe-area-inset-top));
            right: max(6px, env(safe-area-inset-right));
            left: max(6px, env(safe-area-inset-left));
            width: auto;
            max-height: calc(100vh - 12px);
            max-height: calc(100dvh - 12px);
          }
          .scroll {
            max-height: calc(100vh - 12px);
            max-height: calc(100dvh - 12px);
          }
          .rules { grid-template-columns: 1fr; }
        }
        @media (max-height: 700px) {
          .shell {
            top: 6px;
            right: 6px;
            max-height: calc(100vh - 12px);
            max-height: calc(100dvh - 12px);
          }
          .scroll {
            max-height: calc(100vh - 12px);
            max-height: calc(100dvh - 12px);
          }
          header { padding: 13px 16px 11px; }
          h1 { font-size: 21px; }
          .period { margin-top: 3px; }
          main { padding: 13px 16px 16px; }
          .intro { margin-bottom: 10px; }
          .rule { padding: 10px; }
          .rule-tag { margin-bottom: 7px; }
          label { margin-bottom: 7px; }
          input, select { padding: 7px 8px; }
          details { margin-top: 10px; }
          summary { padding: 9px 11px; }
          .wide, .actions { margin-top: 11px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .shell { animation: none; }
        }
      </style>
      <aside class="shell" role="dialog" aria-modal="true" aria-labelledby="diary-title">
        <div class="scroll">
          <header>
            <div>
              <p class="eyebrow">${escapeHtml(modeCopy.eyebrow)}</p>
              <h1 id="diary-title">Diary desk</h1>
              <div class="period">${escapeHtml(period.monthName)} · Fortnight ${period.fortnight} · ${period.year}</div>
            </div>
            <button class="icon-button" type="button" data-action="close" aria-label="Close diary assistant">×</button>
          </header>
          <main>
            <section class="section active" data-section="settings">
              <p class="intro">${escapeHtml(modeCopy.settings)}</p>
              ${rejectedMode ? `<div class="notice"><strong>Member comment:</strong> ${escapeHtml(memberComment || "No comment provided.")}</div>` : ""}
              <div class="mode-switch" role="tablist" aria-label="Diary input method">
                <button class="mode-button active" type="button" role="tab" aria-selected="true" data-input-mode="quick">Quick fill</button>
                <button class="mode-button" type="button" role="tab" aria-selected="false" data-input-mode="excel">Excel schedule</button>
              </div>
              <div data-input-panel="quick">
                <div class="rules">
                  <div class="rule">
                    <span class="rule-tag">Mon–Fri</span>
                    <label>Task
                      <select data-field="weekdayTask">${optionHtml}</select>
                    </label>
                    <label>Subtask
                      <select data-field="weekdaySubtask">${subtaskOptionHtml}</select>
                    </label>
                  </div>
                  <div class="rule">
                    <span class="rule-tag">Sat–Sun</span>
                    <label>Task
                      <select data-field="weekendTask">${optionHtml}</select>
                    </label>
                    <label>Subtask
                      <select data-field="weekendSubtask">${subtaskOptionHtml}</select>
                    </label>
                  </div>
                </div>
                <details>
                  <summary>Exceptions · leave or half-days</summary>
                  <div class="exception-form">
                    <div class="exception-grid">
                      <label>Date
                        <input type="date" data-field="exceptionDate" min="${toIsoDate(formatDate(bounds.start))}" max="${toIsoDate(formatDate(bounds.end))}">
                      </label>
                      <label>Duration
                        <select data-field="exceptionDuration">
                          <option value="1">Full day</option>
                          <option value="0.5">Half day</option>
                        </select>
                      </label>
                    </div>
                    <label>Task
                      <select data-field="exceptionTask">${optionHtml}</select>
                    </label>
                    <label>Subtask
                      <select data-field="exceptionSubtask">
                        <option value="">Select subtask</option>
                        ${subtaskOptionHtml}
                      </select>
                    </label>
                    <label>Other task note
                      <input data-field="exceptionOther" placeholder="Optional">
                    </label>
                    <button class="secondary wide" type="button" data-action="add-exception">Add exception</button>
                    <div class="exception-list" data-role="exceptions"></div>
                  </div>
                </details>
              </div>
              <div class="excel-panel" data-input-panel="excel" hidden>
                <h3>Use a day-by-day workbook</h3>
                <p>Best for mixed tasks or two half-day assignments. The file stays in this browser.</p>
                <a class="template-link" href="https://kaustubhkokadwar721-alt.github.io/icai-diary-assistant/ICAI-Diary-Template.xlsx" target="_blank" rel="noopener">Download Excel template ↗</a>
                <label class="file-picker">
                  Choose completed .xlsx file
                  <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" data-field="excelFile" hidden>
                </label>
                <div class="file-state" data-role="excel-state">No workbook selected.</div>
              </div>
              <div class="status error" data-role="settings-error" hidden></div>
              <button class="primary wide" type="button" data-action="preview">Preview this fortnight →</button>
            </section>

            <section class="section" data-section="preview">
              <h2>Review before saving</h2>
              <p class="intro">${escapeHtml(modeCopy.preview)}</p>
              <div class="metrics">
                <div class="metric"><strong data-metric="add">0</strong><span>to add</span></div>
                <div class="metric"><strong data-metric="correct">0</strong><span>already right</span></div>
                <div class="metric"><strong data-metric="conflicts">0</strong><span>review</span></div>
              </div>
              <div class="preview-list" data-role="preview-list"></div>
              <div data-role="notices"></div>
              <div class="actions">
                <button class="secondary" type="button" data-action="back">← Edit</button>
                <button class="primary" type="button" data-action="save">Save entries</button>
              </div>
            </section>

            <section class="section" data-section="progress">
              <h2 data-role="progress-title">Saving diary</h2>
              <p class="intro">Keep this page open. Each row is verified before the next begins.</p>
              <div class="progress-track"><div class="progress-bar" data-role="progress-bar"></div></div>
              <div class="log" data-role="log"></div>
              <div class="status" data-role="final-status"></div>
              <button class="secondary wide" type="button" data-action="done" hidden>Close</button>
            </section>
          </main>
        </div>
      </aside>
    `;

    const query = (selector) => root.querySelector(selector);
    const queryAll = (selector) => Array.from(root.querySelectorAll(selector));
    const showSection = (name) => {
      for (const section of queryAll(".section")) {
        section.classList.toggle(
          "active",
          section.dataset.section === name,
        );
      }
    };
    const setSelect = (name, value) => {
      const select = query(`[data-field="${name}"]`);
      const matching = Array.from(select.options).find(
        (option) => normalize(option.value) === normalize(value),
      );
      if (matching) select.value = matching.value;
    };
    setSelect("weekdayTask", settings.weekdayTask);
    setSelect("weekdaySubtask", settings.weekdaySubtask);
    setSelect("weekendTask", settings.weekendTask);
    setSelect("weekendSubtask", settings.weekendSubtask);
    setSelect("exceptionTask", settings.weekdayTask);

    let currentSettings = settings;
    let currentPlan = null;
    let inputMode = "quick";
    let importedSchedule = null;

    function showInputMode(mode) {
      inputMode = mode;
      for (const button of queryAll("[data-input-mode]")) {
        const active = button.dataset.inputMode === mode;
        button.classList.toggle("active", active);
        button.setAttribute("aria-selected", String(active));
      }
      for (const panel of queryAll("[data-input-panel]")) {
        panel.hidden = panel.dataset.inputPanel !== mode;
      }
      const error = query('[data-role="settings-error"]');
      error.hidden = true;
      error.textContent = "";
    }

    for (const button of queryAll("[data-input-mode]")) {
      button.addEventListener("click", () =>
        showInputMode(button.dataset.inputMode),
      );
    }

    query('[data-field="excelFile"]').addEventListener(
      "change",
      async (event) => {
        const input = event.currentTarget;
        const file = input.files?.[0];
        const state = query('[data-role="excel-state"]');
        const error = query('[data-role="settings-error"]');
        importedSchedule = null;
        if (!file) {
          state.textContent = "No workbook selected.";
          return;
        }
        state.textContent = `Checking ${file.name}…`;
        error.hidden = true;
        try {
          importedSchedule = await parseExcelSchedule(file, period);
          state.textContent = `${file.name} ready · ${importedSchedule.entries.length} rows checked.`;
        } catch (caught) {
          input.value = "";
          state.textContent = "Workbook not accepted.";
          error.hidden = false;
          error.textContent = caught.message;
        }
      },
    );

    function renderExceptions() {
      const container = query('[data-role="exceptions"]');
      if (!currentSettings.exceptions.length) {
        container.innerHTML =
          '<div class="intro">No exceptions. The usual rules apply every day.</div>';
        return;
      }
      container.innerHTML = currentSettings.exceptions
        .map(
          (entry, index) => `
            <div class="exception-item">
              <span><strong>${escapeHtml(fromIsoDate(entry.date))}</strong> · ${entry.duration === 1 ? "full" : "half"} · ${escapeHtml(entry.task)} / ${escapeHtml(entry.subtask)}</span>
              <button type="button" data-remove-exception="${index}" aria-label="Remove exception">Remove</button>
            </div>`,
        )
        .join("");
      for (const button of queryAll("[data-remove-exception]")) {
        button.addEventListener("click", () => {
          currentSettings.exceptions.splice(
            Number(button.dataset.removeException),
            1,
          );
          writeSettings(currentSettings);
          renderExceptions();
        });
      }
    }
    renderExceptions();

    query('[data-action="close"]').addEventListener("click", () => host.remove());
    query('[data-action="done"]').addEventListener("click", () => host.remove());
    query('[data-action="back"]').addEventListener("click", () =>
      showSection("settings"),
    );

    query('[data-action="add-exception"]').addEventListener("click", () => {
      const date = query('[data-field="exceptionDate"]').value;
      const task = query('[data-field="exceptionTask"]').value;
      const subtask = query('[data-field="exceptionSubtask"]').value.trim();
      const duration = Number(
        query('[data-field="exceptionDuration"]').value,
      );
      const otherTask = query('[data-field="exceptionOther"]').value.trim();
      const error = query('[data-role="settings-error"]');
      if (!date || !task || !subtask) {
        error.hidden = false;
        error.textContent = "Choose a date, task, and subtask for the exception.";
        return;
      }
      error.hidden = true;
      currentSettings.exceptions.push({
        date,
        duration,
        task,
        subtask,
        otherTask,
      });
      currentSettings.exceptions.sort((left, right) =>
        left.date.localeCompare(right.date),
      );
      writeSettings(currentSettings);
      renderExceptions();
      query('[data-field="exceptionSubtask"]').value = "";
      query('[data-field="exceptionOther"]').value = "";
    });

    query('[data-action="preview"]').addEventListener("click", () => {
      const error = query('[data-role="settings-error"]');
      try {
        if (inputMode === "excel") {
          if (!importedSchedule) {
            throw new Error("Choose and validate the completed Excel template first.");
          }
        } else {
          currentSettings = {
            ...currentSettings,
            weekdayTask: query('[data-field="weekdayTask"]').value,
            weekdaySubtask: query('[data-field="weekdaySubtask"]').value.trim(),
            weekendTask: query('[data-field="weekendTask"]').value,
            weekendSubtask: query('[data-field="weekendSubtask"]').value.trim(),
          };
          if (
            !currentSettings.weekdayTask ||
            !currentSettings.weekdaySubtask ||
            !currentSettings.weekendTask ||
            !currentSettings.weekendSubtask
          ) {
            throw new Error("Both usual rules need a task and subtask.");
          }
          writeSettings(currentSettings);
        }
        currentPlan = buildPlan(
          currentSettings,
          period,
          readRows(),
          inputMode === "excel" ? importedSchedule.entries : null,
        );
        error.hidden = true;

        query('[data-metric="add"]').textContent = currentPlan.add.length;
        query('[data-metric="correct"]').textContent =
          currentPlan.already.length;
        query('[data-metric="conflicts"]').textContent =
          currentPlan.conflicts.length;
        query('[data-role="preview-list"]').innerHTML = currentPlan.add.length
          ? currentPlan.add
              .map(
                (entry) => `
                  <div class="preview-row">
                    <time>${escapeHtml(entry.date)}</time>
                    <span>${entry.duration === 1 ? "Full day" : "Half day"} · ${escapeHtml(entry.task)} / ${escapeHtml(entry.subtask)}</span>
                  </div>`,
              )
              .join("")
          : '<div class="notice">Nothing new needs to be saved.</div>';

        const notices = [];
        if (currentPlan.conflicts.length) {
          notices.push(
            `<div class="notice error"><strong>Not changed:</strong> ${currentPlan.conflicts.map((item) => escapeHtml(item.date)).join(", ")} already contain different entries.</div>`,
          );
        }
        if (currentPlan.futureDates) {
          notices.push(
            `<div class="notice">${currentPlan.futureDates} future date(s) are left alone.</div>`,
          );
        }
        if (currentPlan.ignoredExceptions.length) {
          notices.push(
            `<div class="notice">Exceptions outside this fortnight were ignored: ${currentPlan.ignoredExceptions.map(escapeHtml).join(", ")}.</div>`,
          );
        }
        query('[data-role="notices"]').innerHTML = notices.join("");
        const saveButton = query('[data-action="save"]');
        saveButton.disabled = currentPlan.add.length === 0;
        saveButton.textContent = currentPlan.add.length
          ? `Save ${currentPlan.add.length} ${currentPlan.add.length === 1 ? "entry" : "entries"}`
          : "Nothing to save";
        showSection("preview");
      } catch (caught) {
        error.hidden = false;
        error.textContent = caught.message;
      }
    });

    query('[data-action="save"]').addEventListener("click", async () => {
      if (!currentPlan?.add.length) return;
      const saveButton = query('[data-action="save"]');
      saveButton.disabled = true;
      try {
        await preflightEntryChoices(currentPlan.add);
      } catch (caught) {
        query('[data-role="notices"]').innerHTML =
          `<div class="notice error"><strong>Nothing saved:</strong> ${escapeHtml(caught.message)}</div>`;
        saveButton.disabled = false;
        return;
      }
      saveButton.disabled = false;
      const confirmed = diaryWindow.confirm(
        `Save ${currentPlan.add.length} diary ${currentPlan.add.length === 1 ? "entry" : "entries"} to ICAI?\n\n${modeCopy.confirm}`,
      );
      if (!confirmed) return;

      showSection("progress");
      const log = query('[data-role="log"]');
      const bar = query('[data-role="progress-bar"]');
      const status = query('[data-role="final-status"]');
      const done = query('[data-action="done"]');
      log.textContent = "";
      status.textContent = "";
      status.className = "status";

      try {
        for (let index = 0; index < currentPlan.add.length; index += 1) {
          const entry = currentPlan.add[index];
          log.textContent += `${entry.date} · saving…\n`;
          await saveEntry(entry);
          log.textContent += `${entry.date} · verified\n`;
          bar.style.width = `${((index + 1) / currentPlan.add.length) * 100}%`;
        }
        status.classList.add("success");
        status.textContent = `${currentPlan.add.length} ${currentPlan.add.length === 1 ? "entry" : "entries"} saved. ${modeCopy.success}`;
        query('[data-role="progress-title"]').textContent = "Diary updated";
      } catch (caught) {
        status.classList.add("error");
        status.textContent = caught.message;
        log.textContent += `Stopped safely. Run Preview again to continue.\n`;
        query('[data-role="progress-title"]').textContent = "Needs attention";
      }
      done.hidden = false;
    });
  };
})(window);
