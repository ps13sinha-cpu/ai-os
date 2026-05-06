const { ipcRenderer } = require("electron");
const $ = (q) => document.querySelector(q);

// --- Styled Event Logger ---
function logEvent(msg, type = "info") {
  const ul = document.getElementById("eventLog");
  if (!ul) return;
  let color = "#9fc4ff";
  if (type === "warn") color = "var(--warn)";
  if (type === "error") color = "var(--bad)";
  if (type === "ok") color = "var(--ok)";
  const li = document.createElement("li");
  li.style.cssText = `
    display:flex;align-items:center;justify-content:space-between;
    padding:8px 10px;border:1px solid #1b2743;border-radius:10px;
    background:#0d1323;font-size:13px;animation: floatIn .3s ease;
  `;
  li.innerHTML = `
    <div style="display:flex;gap:8px;align-items:center;">
      <div style="width:6px;height:100%;border-radius:2px;background:${color}"></div>
      <div>
        <div style="font-size:12px;color:var(--sub)">${new Date().toLocaleTimeString()}</div>
        <div style="font-weight:500;color:${color}">${msg}</div>
      </div>
    </div>`;
  ul.prepend(li);
  if (ul.children.length > 50) ul.removeChild(ul.lastChild);
}

// Buffers
let cpuSeries = [], memSeries = [], tempSeries = [];
const MAX_POINTS = 160;

// Canvases
const cpuCanvas = document.getElementById("chartCPU");
const predCanvas = document.getElementById("chartPred");
const powerCanvas = document.getElementById("chartPower");

// Forecast (simple avg + jitter)
function forecast(series, steps = 10) {
  if (!series || series.length < 5) return [];
  const last = series.slice(-8);
  let avg = last.reduce((a, b) => a + b, 0) / last.length;
  const out = [];
  for (let i = 0; i < steps; i++) {
    avg += Math.random() * 2 - 1;
    out.push(Math.max(0, Math.min(100, avg)));
  }
  return out;
}

// --- Anomaly detection helpers ---
function rollingStats(series, window = 30) {
  const win = series.slice(-window);
  if (win.length === 0) return { mu: 0, sd: 1 };
  const mu = win.reduce((a,b)=>a+b,0)/win.length;
  const sd = Math.sqrt(win.reduce((a,b)=>a+(b-mu)**2,0)/win.length) || 1;
  return { mu, sd };
}
function anomalyCheck(series, latest, window = 30) {
  const { mu, sd } = rollingStats(series, window);
  const z = (latest - mu) / sd;
  return { z, is: Math.abs(z) > 2.1, mu: mu.toFixed(1), sd: sd.toFixed(1) };
}

// --- Stats listener ---
ipcRenderer.on("system-stats", (event, data) => {
  if (!data) return;

  $("#cpuNow").textContent = (data.cpu || 0).toFixed(1) + "%";
  $("#memNow").textContent = (data.mem || 0).toFixed(1) + "%";
  $("#ioNow").textContent = (data.io || 0).toFixed(1) + " MB/s";
  $("#netNow").textContent = (data.net || 0).toFixed(1) + " Mbps";
  $("#batteryPct").textContent = typeof data.battery === "number" ? data.battery.toFixed(0) + "%" : "N/A";
  $("#tempC").textContent = typeof data.temp === "number" ? data.temp.toFixed(1) + "°C" : "N/A";

  if (Math.random() < 0.3)
    logEvent(`CPU ${data.cpu.toFixed(1)}% | MEM ${data.mem.toFixed(1)}% | TEMP ${data.temp}°C`, "info");

  if (data.cpu !== undefined) cpuSeries.push(data.cpu);
  if (data.mem !== undefined) memSeries.push(data.mem);
  if (data.temp !== undefined) tempSeries.push(data.temp);

  if (cpuSeries.length > MAX_POINTS) cpuSeries.shift();
  if (memSeries.length > MAX_POINTS) memSeries.shift();
  if (tempSeries.length > MAX_POINTS) tempSeries.shift();

  const cpuPred = forecast(cpuSeries, 10);
  const memPred = forecast(memSeries, 10);

  // ✅ AI Prediction numeric display
  if ($("#predCPU")) $("#predCPU").textContent = (cpuPred.at(-1) || 0).toFixed(0) + "%";
  if ($("#predMem")) $("#predMem").textContent = (memPred.at(-1) || 0).toFixed(0) + "%";

  // --- Update Copilot status dynamically ---
  updateCopilotMessage(data);

  // 🔥 --- BEAUTIFIED CPU + MEM GRAPH ---
  if (cpuCanvas) {
    const ctx = cpuCanvas.getContext("2d");
    const W = cpuCanvas.clientWidth, H = cpuCanvas.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    cpuCanvas.width = W * dpr; cpuCanvas.height = H * dpr;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, H);

    const pad = 10, w = W - pad * 2, h = H - pad * 2;
    const maxVal = Math.max(...cpuSeries, ...memSeries, 100);
    const scaleY = v => pad + h - (v / maxVal) * h;
    const x = (i, total) => pad + (i / (total - 1)) * w;

    ctx.strokeStyle = "#182030"; ctx.lineWidth = 1; ctx.globalAlpha = 0.3;
    for (let i = 0; i <= 5; i++) {
      const y = pad + (i / 5) * h;
      ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const smoothCurve = (arr, color, fillColor) => {
      ctx.beginPath();
      ctx.moveTo(x(0, arr.length), scaleY(arr[0]));
      for (let i = 1; i < arr.length - 2; i++) {
        const xc = (x(i, arr.length) + x(i + 1, arr.length)) / 2;
        const yc = (scaleY(arr[i]) + scaleY(arr[i + 1])) / 2;
        ctx.quadraticCurveTo(x(i, arr.length), scaleY(arr[i]), xc, yc);
      }
      ctx.quadraticCurveTo(x(arr.length - 2, arr.length), scaleY(arr[arr.length - 2]),
        x(arr.length - 1, arr.length), scaleY(arr[arr.length - 1]));
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      ctx.shadowBlur = 8;
      ctx.shadowColor = color + "55";
      ctx.stroke();
      ctx.shadowBlur = 0;
      const grad = ctx.createLinearGradient(0, pad, 0, H);
      grad.addColorStop(0, fillColor + "55");
      grad.addColorStop(1, fillColor + "00");
      ctx.lineTo(W - pad, H - pad);
      ctx.lineTo(pad, H - pad);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    };

    smoothCurve(cpuSeries, "#7c5cff", "#7c5cff");
    smoothCurve(memSeries, "#22c55e", "#22c55e");

    ctx.fillStyle = "#7c5cff"; ctx.fillText("CPU", pad + 4, 14);
    ctx.fillStyle = "#22c55e"; ctx.fillText("MEM", pad + 44, 14);
  }

  // --- AI Prediction Graph ---
  if (predCanvas) {
    const ctx = predCanvas.getContext("2d");
    const W = predCanvas.clientWidth, H = predCanvas.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    predCanvas.width = W * dpr; predCanvas.height = H * dpr;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, H);

    if (cpuSeries.length < 3 || memSeries.length < 3) {
      ctx.fillStyle = "#9fc4ff";
      ctx.fillText("⏳ Collecting data for prediction...", 20, H / 2);
      return;
    }

    const scaleY = (v) => H - (v / 100) * H;
    const draw = (data, color) => {
      ctx.beginPath();
      ctx.moveTo(0, scaleY(data[0]));
      for (let i = 1; i < data.length - 2; i++) {
        const xc = ((i) / (data.length - 1)) * (W * 0.7);
        const yc = scaleY(data[i]);
        ctx.quadraticCurveTo(xc, yc, ((i + 1) / (data.length - 1)) * (W * 0.7), scaleY(data[i + 1]));
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.shadowBlur = 6;
      ctx.shadowColor = color + "66";
      ctx.stroke();
      ctx.shadowBlur = 0;
    };

    draw(cpuSeries.slice(-60), "#4c9fff");
    draw(memSeries.slice(-60), "#22c55e");

    const drawForecast = (base, pred, color) => {
      const baseX = W * 0.7;
      const baseY = scaleY(base.at(-1));
      ctx.beginPath();
      ctx.moveTo(baseX, baseY);
      pred.forEach((v, i) => {
        const px = baseX + ((i + 1) / pred.length) * (W * 0.3);
        const py = scaleY(v);
        ctx.lineTo(px, py);
      });
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.setLineDash([]);
    };

    drawForecast(cpuSeries, cpuPred, "#9fc4ff");
    drawForecast(memSeries, memPred, "#a3e635");
  }

  // --- Power Graph (Temperature) ---
  if (tempSeries.length > 2) {
    const ctx = powerCanvas.getContext("2d");
    const W = powerCanvas.clientWidth, H = powerCanvas.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    powerCanvas.width = W * dpr; powerCanvas.height = H * dpr;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, H);
    const scaleY = (v) => H - (v / 100) * H;
    ctx.beginPath();
    ctx.moveTo(0, scaleY(tempSeries[0]));
    for (let i = 1; i < tempSeries.length; i++) {
      ctx.lineTo((i / (tempSeries.length - 1)) * W, scaleY(tempSeries[i]));
    }
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 2;
    ctx.shadowBlur = 6;
    ctx.shadowColor = "#f59e0b88";
    ctx.stroke();
  }

  // --- Processes Table (unchanged) ---
  const tbody = document.getElementById("procBody");
  if (tbody) {
    tbody.innerHTML = "";
    if (Array.isArray(data.processes) && data.processes.length > 0) {
      data.processes.forEach(proc => {
        const tr = document.createElement("tr");
        tr.style.borderBottom = "1px solid #1b2743";
        tr.innerHTML = `
          <td style="padding:8px; color:var(--sub)">${proc.pid || "-"}</td>
          <td style="padding:8px;">${proc.name || "?"}</td>
          <td style="padding:8px;">${(proc.cpu || 0).toFixed(1)}</td>
          <td style="padding:8px;">${(proc.mem || 0).toFixed(1)}</td>
          <td style="padding:8px;">${proc.priority || "Normal"}</td>
          <td style="padding:8px;">
            <button class="btn kill-btn" data-pid="${proc.pid}" style="padding:4px 8px; border:1px solid #283252; border-radius:8px; background:#1a2440; color:var(--text);">Kill</button>
          </td>`;
        tbody.appendChild(tr);
      });
      tbody.querySelectorAll(".kill-btn").forEach(btn => {
        btn.onclick = (e) => {
          const pid = e.target.getAttribute("data-pid");
          ipcRenderer.send("kill-process", pid);
          logEvent("Kill request sent for PID " + pid, "warn");
        };
      });
    } else {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td colspan="6" style="padding:8px; color:var(--sub); text-align:center;">No process data</td>`;
      tbody.appendChild(tr);
    }
  }

  // --- Anomaly Detection ---
  const anomalyList = $("#anomalyList");
  if (anomalyList) {
    anomalyList.innerHTML = "";
    const aCPU = anomalyCheck(cpuSeries, data.cpu || 0);
    const aMem = anomalyCheck(memSeries, data.mem || 0);
    const pushItem = (label, a, value) => {
      const li = document.createElement("li");
      li.style.cssText =
        "display:flex;justify-content:space-between;align-items:center;background:#0d1323;border:1px solid #1b2743;border-radius:10px;padding:8px 10px;";
      li.innerHTML = `
        <div style="display:flex;gap:8px;align-items:center;">
          <div style="width:8px;height:8px;border-radius:999px;background:${a.is ? "var(--bad)" : "#2dd4bf"}"></div>
          <strong>${label}</strong>
          <span style="color:var(--sub);font-size:12px;">z=${a.z.toFixed(2)} (μ=${a.mu}, σ=${a.sd})</span>
        </div>
        <div>${value}</div>`;
      anomalyList.appendChild(li);
    };
    pushItem("CPU", aCPU, (data.cpu || 0).toFixed(1) + "%");
    pushItem("Memory", aMem, (data.mem || 0).toFixed(1) + "%");
  }
});

// --- Control Buttons ---
$("#btnBoost").addEventListener("click",()=>{ipcRenderer.send("control-action","boost");appendCopilotMessage("⚡ Boost mode activated – performance prioritized.","ai");logEvent("Boost mode activated ⚡","ok");});
$("#btnBalance").addEventListener("click",()=>{ipcRenderer.send("control-action","balance");appendCopilotMessage("⚖ Balanced mode set – stability ensured.","ai");logEvent("Balanced mode set ⚖","info");});
$("#btnEco").addEventListener("click",()=>{ipcRenderer.send("control-action","eco");appendCopilotMessage("🌱 Eco mode – optimizing for low power.","ai");logEvent("Eco mode activated 🌱","info");});

// ======================================================
// 🧠 SYSTEM COPILOT – Embedded (Integrated UI)
// ======================================================

function initSystemCopilot() {
  const copilotBlock = $("#systemCopilot");
  if (!copilotBlock) return;

  copilotBlock.innerHTML = `
    <div style="padding:8px 12px; background:#101725; border-radius:10px 10px 0 0; font-weight:600; color:#9fc4ff;">
      🤖 System Copilot – AI Assistant
    </div>
    <div id="copilotChat" style="height:160px; overflow-y:auto; padding:8px; background:#0d1323; display:flex; flex-direction:column; gap:4px; font-size:14px;"></div>
    <div style="display:flex; border-top:1px solid #1b2743;">
      <input id="copilotInput" placeholder="Ask me anything..." style="flex:1; background:#0b0f1a; border:none; color:#e5e7eb; padding:10px; outline:none; border-radius:0 0 0 10px;">
      <button id="copilotSend" style="background:#1a2440; border:none; padding:10px 16px; cursor:pointer; color:#9fc4ff; border-radius:0 0 10px 0;">➤</button>
    </div>
  `;

  appendCopilotMessage("👋 Hi, I’m your Piyush's Copilot. I monitor, analyze, and assist with system performance.", "ai");
  appendCopilotMessage("If you want to see what can i do ask me anthing");

  const input = $("#copilotInput");
  const sendBtn = $("#copilotSend");

  sendBtn.onclick = () => {
    if (!input.value.trim()) return;
    handleCommand(input.value);
    input.value = "";
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") sendBtn.click(); });
}

// --- Add message to chat ---
function appendCopilotMessage(text, from = "ai") {
  const chat = $("#copilotChat");
  if (!chat) return;
  const msg = document.createElement("div");
  msg.style.cssText = `
    padding:8px 10px; border-radius:10px; line-height:1.4;
    background:${from === "ai" ? "#162040" : "#1a2440"}; 
    align-self:${from === "ai" ? "flex-start" : "flex-end"};
    color:${from === "ai" ? "#9fc4ff" : "#e5e7eb"};
    max-width:85%; animation: floatIn .2s ease;
  `;
  msg.textContent = text;
  chat.appendChild(msg);
  chat.scrollTop = chat.scrollHeight;
}

// --- Handle commands ---
function handleCommand(cmd) {
  cmd = cmd.toLowerCase().trim();
  appendCopilotMessage(cmd, "user");
  logEvent("Copilot command: " + cmd, "info");

  if (cmd.includes("cpu")) appendCopilotMessage("📊 CPU usage: " + $("#cpuNow").textContent, "ai");
  else if (cmd.includes("mem")) appendCopilotMessage("💾 Memory usage: " + $("#memNow").textContent, "ai");
  else if (cmd.includes("temp")) appendCopilotMessage("🌡 Temperature: " + $("#tempC").textContent, "ai");
  else if (cmd.includes("boost")) { ipcRenderer.send("control-action","boost"); appendCopilotMessage("⚡ Boost mode activated!", "ai"); }
  else if (cmd.includes("eco")) { ipcRenderer.send("control-action","eco"); appendCopilotMessage("🌱 Eco mode activated.", "ai"); }
  else if (cmd.includes("balance")) { ipcRenderer.send("control-action","balance"); appendCopilotMessage("⚖ Balanced mode set.", "ai"); }
else {
  appendCopilotMessage("🧠 Thinking...", "ai");
  ipcRenderer.invoke("copilot-query", cmd).then(reply => {
    appendCopilotMessage(reply, "ai")
    return cmd;
  });
}}


// --- Dynamic system comments ---
function updateCopilotMessage(data) {
  if (!data) return;
  if (data.cpu > 85) appendCopilotMessage("🚨 High CPU detected – optimizing processes...", "ai");
  else if (data.mem > 85) appendCopilotMessage("💡 Memory load high – clearing cache...", "ai");
  else if (data.temp > 75) appendCopilotMessage("🔥 System temperature high – cooling engaged...", "ai");
}

// --- Initialize ---
window.addEventListener("DOMContentLoaded", initSystemCopilot);
