// // ========================================================
// // ✅ Secure Environment Setup
// // ========================================================
// // require("dotenv").config();
// // const { app, BrowserWindow, ipcMain } = require("electron");
// const si = require("systeminformation");
// // const OpenAI = require("openai");

// // // Create OpenAI client (ensure your .env has OPENAI_API_KEY)
// // const openai = new OpenAI({
// //   apiKey: process.env.OPENAI_API_KEY,
// // });

// // // ========================================================
// // // 🧠 Copilot AI Query Handler
// // // ========================================================
// // ipcMain.handle("copilot-query", async (event, userMessage) => {
// //   try {
// //     const res = await openai.chat.completions.create({
// //       model: "gpt-4o-mini",
// //       messages: [
// //         {
// //           role: "system",
// //           content:
// //             "You are an intelligent system copilot inside a futuristic AI-powered OS. You help the user interpret system stats, predict performance, explain anomalies, and respond naturally to questions.",
// //         },
// //         { role: "user", content: userMessage },
// //       ],
// //     });
// //     return res.choices[0].message.content;
// //   } catch (err) {
// //     console.error("Copilot Error:", err);
// //     return "⚠️ Unable to connect to AI service. Check your internet or API key.";
// //   }
// // });
// require("dotenv").config();
// const { app, BrowserWindow, ipcMain } = require("electron");
// const OpenAI = require("openai");

// // ✅ Check if key loaded
// if (!process.env.OPENAI_API_KEY) {
//   console.error("❌ OPENAI_API_KEY not found in .env");
//   process.exit(1);
// }

// // ✅ Initialize OpenAI client properly
// const openai = new OpenAI({
//   apiKey: process.env.OPENAI_API_KEY,
// });

// // ========================================================
// // 🧠 Copilot AI Query Handler
// // ========================================================
// ipcMain.handle("copilot-query", async (event, userMessage) => {
//   try {
//     const res = await openai.chat.completions.create({
//       model: "gpt-4o-mini",
//       messages: [
//         {
//           role: "system",
//           content:
//             "You are an intelligent system copilot inside a futuristic AI-powered OS.",
//         },
//         { role: "user", content: userMessage },
//       ],
//     });

//     return res.choices[0].message.content;
//   } catch (err) {
//     console.error("Copilot Error:", err);
//     // ❌ This line caused your ReferenceError
//     // console.log(OPENAI_API_KEY)

//     // ✅ Fix: Use process.env
//     console.log("Loaded key:", process.env.OPENAI_API_KEY ? "✅ Present" : "❌ Missing");
//     return "⚠️ Unable to connect to AI service. Check your internet or API key.";
//   }
// });


// // ========================================================
// // 🖥️ Electron App Window Setup
// // ========================================================
// let win;

// function createWindow() {
//   win = new BrowserWindow({
//     width: 1300,
//     height: 820,
//     webPreferences: {
//       nodeIntegration: true,
//       contextIsolation: false,
//     },
//   });

//   win.loadFile("index.html");

//   win.webContents.once("dom-ready", () => {
//     console.log("✅ UI Loaded, starting system info loop...");
//   });

//   // Send system stats every 2 seconds
//   setInterval(async () => {
//     try {
//       const [cpu, mem, battery, temp, netArr, io, procs] = await Promise.all([
//         si.currentLoad(),
//         si.mem(),
//         si.battery().catch(() => ({})),
//         si.cpuTemperature().catch(() => ({})),
//         si.networkStats().catch(() => [{}]),
//         si.disksIO().catch(() => ({})),
//         si.processes().catch(() => ({ list: [] })),
//       ]);

//       // 🧠 Build stats safely
//       const stats = {
//         cpu: cpu?.currentload || 0,
//         mem: mem?.total ? (mem.active / mem.total) * 100 : 0,
//         battery:
//           typeof battery.percent === "number"
//             ? battery.percent
//             : battery.hasbattery
//             ? 0
//             : 50, // default to 50 if undetectable
//         temp:
//           typeof temp.main === "number"
//             ? temp.main
//             : temp?.cores?.length
//             ? temp.cores.reduce((a, b) => a + b, 0) / temp.cores.length
//             : 40, // fallback average
//         net: netArr && netArr[0] ? netArr[0].rx_sec / 1024 : 0, // KB/s → MB/s
//         io: io?.rIO ? io.rIO / 1024 : 0, // KB/s → MB/s

//         // 🔥 Top 10 processes by CPU usage
//         processes: procs?.list
//           ? procs.list
//               .sort((a, b) => b.cpu - a.cpu)
//               .slice(0, 10)
//               .map((p) => ({
//                 pid: p.pid,
//                 name: p.name,
//                 cpu: p.cpu || 0,
//                 mem: p.mem || 0,
//                 priority: p.priority || "Normal",
//               }))
//           : [],
//       };

//       // Debug log
//       console.log(
//         `📤 CPU: ${stats.cpu.toFixed(1)}% | MEM: ${stats.mem.toFixed(
//           1
//         )}% | TEMP: ${stats.temp}°C | BAT: ${stats.battery}%`
//       );

//       // Send to renderer
//       if (win && !win.isDestroyed()) {
//         win.webContents.send("system-stats", stats);
//       }
//     } catch (err) {
//       console.error("❌ Error fetching stats:", err);
//     }
//   }, 2000);
// }

// app.whenReady().then(createWindow);

// // Optional: handle kill-process request
// ipcMain.on("kill-process", (event, pid) => {
//   console.log(`🧨 Kill process request for PID ${pid}`);
// });

// ========================================================
// ✅ Secure Environment Setup (load first)
// ========================================================
require("dotenv").config();
const { app, BrowserWindow, ipcMain } = require("electron");
const si = require("systeminformation");
const OpenAI = require("openai");

// ========================================================
// 🔐 Validate API Key
// ========================================================
if (!process.env.OPENAI_API_KEY || !process.env.OPENAI_API_KEY.startsWith("sk-")) {
  console.error("❌ OPENAI_API_KEY missing or invalid. Check your .env file.");
  console.log("Expected format: OPENAI_API_KEY=sk-xxxx");
  app.quit();
}

// Show partial key for sanity check
console.log("🔑 Using OpenAI Key:", process.env.OPENAI_API_KEY.slice(0, 10) + "...");

// ========================================================
// 🤖 Initialize OpenAI client
// ========================================================
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY.trim(),
});

// ========================================================
// 🧠 Copilot AI Query Handler
// ========================================================
ipcMain.handle("copilot-query", async (event, userMessage) => {
  try {
    console.log("🗣️ Copilot Query:", userMessage);

    const res = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content:
            "You are an intelligent system copilot inside a futuristic AI-powered OS. You interpret system stats, predict performance, explain anomalies, and respond naturally.",
        },
        { role: "user", content: userMessage },
      ],
    });

    const output = res.choices?.[0]?.message?.content || "No response from AI.";
    console.log("🤖 Copilot Response:", output);
    return output;
  } catch (err) {
    console.error("❌ Copilot Error:", err.message);
    console.error(err);
    return "⚠️ Unable to connect to AI service. Check your internet or API key.";
  }
});

// ========================================================
// 🖥️ Electron App Window Setup
// ========================================================
let win;

function createWindow() {
  win = new BrowserWindow({
    width: 1300,
    height: 820,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false, // ✅ needed for ipc in this setup
    },
  });

  win.loadFile("index.html");

  win.webContents.once("dom-ready", () => {
    console.log("✅ UI Loaded, starting system info loop...");
  });

  // ========================================================
  // 🔁 Send system stats every 2 seconds
  // ========================================================
  setInterval(async () => {
    try {
      const [cpu, mem, battery, temp, netArr, io, procs] = await Promise.all([
        si.currentLoad(),
        si.mem(),
        si.battery().catch(() => ({})),
        si.cpuTemperature().catch(() => ({})),
        si.networkStats().catch(() => [{}]),
        si.disksIO().catch(() => ({})),
        si.processes().catch(() => ({ list: [] })),
      ]);

      const stats = {
        cpu: cpu?.currentload || 0,
        mem: mem?.total ? (mem.active / mem.total) * 100 : 0,
        battery:
          typeof battery.percent === "number"
            ? battery.percent
            : battery.hasbattery
            ? 0
            : 50,
        temp:
          typeof temp.main === "number"
            ? temp.main
            : temp?.cores?.length
            ? temp.cores.reduce((a, b) => a + b, 0) / temp.cores.length
            : 40,
        net: netArr && netArr[0] ? netArr[0].rx_sec / 1024 : 0,
        io: io?.rIO ? io.rIO / 1024 : 0,
        processes: procs?.list
          ? procs.list
              .sort((a, b) => b.cpu - a.cpu)
              .slice(0, 10)
              .map((p) => ({
                pid: p.pid,
                name: p.name,
                cpu: p.cpu || 0,
                mem: p.mem || 0,
                priority: p.priority || "Normal",
              }))
          : [],
      };

      console.log(
        `📤 CPU: ${stats.cpu.toFixed(1)}% | MEM: ${stats.mem.toFixed(
          1
        )}% | TEMP: ${stats.temp}°C | BAT: ${stats.battery}%`
      );

      if (win && !win.isDestroyed()) {
        win.webContents.send("system-stats", stats);
      }
    } catch (err) {
      console.error("❌ Error fetching stats:", err);
    }
  }, 2000);
}

// ========================================================
// 🚀 App Startup
// ========================================================
app.whenReady().then(() => {
  // Ensure the key is visible to subprocesses (renderer)
  process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY.trim();
  createWindow();
});

// ========================================================
// 🧨 Kill Process Request Handler
// ========================================================
ipcMain.on("kill-process", (event, pid) => {
  console.log(`🧨 Kill process request for PID ${pid}`);
});
