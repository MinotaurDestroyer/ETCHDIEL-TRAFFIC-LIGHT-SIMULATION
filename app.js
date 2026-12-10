// =========================================================================
// 1. FINITE-STATE MACHINE (FSM) CONSTANTS & SIMULATION STATE
// =========================================================================
const STATES = {
  GREEN:  { code: "2'b00", dec: 0, name: 'GREEN',  r: 0, y: 0, g: 1, w: 0, color: '#83D7EA' },
  YELLOW: { code: "2'b01", dec: 1, name: 'YELLOW', r: 0, y: 1, g: 0, w: 0, color: '#4688BD' },
  RED:    { code: "2'b10", dec: 2, name: 'RED',    r: 1, y: 0, g: 0, w: 0, color: '#304B8E' },
  WALK:   { code: "2'b11", dec: 3, name: 'WALK',   r: 1, y: 0, g: 0, w: 1, color: '#83D7EA' }
};

const sim = {
  currentState: 'GREEN',
  reset: 0,
  pedReq: 0,
  extensionMode: false, // Section 10 challenge toggle
  clkLevel: 0,
  isRunning: true,
  freqHz: 0.8,
  cycleCount: 0,
  simTimeNs: 0,
  activeCodeTab: 'rtl',
  viewMode: 'split',
  waveHistory: [],
  maxWaveSamples: 28
};

// =========================================================================
// 2. THEME MANAGEMENT (LIGHT MODE / DARK MODE WITH SAFE PERSISTENCE)
// =========================================================================
let isDarkMode = false;

function loadSavedTheme() {
  try {
    const saved = localStorage.getItem('project6_fsm_theme');
    if (saved === 'dark') {
      isDarkMode = true;
    }
  } catch (e) {
    // Fallback silently if storage is restricted
  }
  applyThemeMode(isDarkMode, false);
}

function toggleThemeMode() {
  isDarkMode = !isDarkMode;
  applyThemeMode(isDarkMode, true);
}

function applyThemeMode(dark, persist = true) {
  const htmlEl = document.documentElement;
  htmlEl.classList.toggle('dark', dark);

  const sunIcon = document.getElementById('icon-theme-sun');
  const moonIcon = document.getElementById('icon-theme-moon');
  const labelEl = document.getElementById('label-theme-mode');

  if (sunIcon && moonIcon && labelEl) {
    sunIcon.classList.toggle('hidden', !dark);
    moonIcon.classList.toggle('hidden', dark);
    labelEl.textContent = dark ? 'Light' : 'Dark';
  }

  // Sync 3D studio backdrop & workbench mat while preserving green PCB + black hardware
  if (window.threeSceneRefs && window.threeSceneRefs.scene) {
    const refs = window.threeSceneRefs;
    const backdropHex = dark ? 0x0B1120 : 0xF0EFE0;
    const matHex = dark ? 0x162035 : 0xE5E3CE;
    refs.scene.background.setHex(backdropHex);
    if (refs.scene.fog) refs.scene.fog.color.setHex(backdropHex);
    if (refs.workbenchMat) refs.workbenchMat.color.setHex(matHex);
  }

  if (persist) {
    try {
      localStorage.setItem('project6_fsm_theme', dark ? 'dark' : 'light');
    } catch (e) {}
  }

  setViewMode(sim.viewMode);
}

// =========================================================================
// 3. CLOCKING & FSM TRANSITION LOGIC
// =========================================================================
function computeNextState() {
  if (sim.reset === 1) return 'GREEN';
  switch (sim.currentState) {
    case 'GREEN':
      return 'YELLOW';
    case 'YELLOW':
      return 'RED';
    case 'RED':
      if (sim.extensionMode && sim.pedReq === 1) {
        return 'WALK';
      }
      return 'GREEN';
    case 'WALK':
      return 'GREEN';
    default:
      return 'GREEN';
  }
}

function recordWaveSample(isRisingEdge = false) {
  const st = STATES[sim.currentState];
  sim.waveHistory.push({
    clk: sim.clkLevel,
    rst: sim.reset,
    state: sim.currentState,
    r: st.r,
    y: st.y,
    g: st.g,
    w: st.w,
    rising: isRisingEdge
  });
  if (sim.waveHistory.length > sim.maxWaveSamples) {
    sim.waveHistory.shift();
  }
}

// Seed initial waveform samples
for (let i = 0; i < 10; i++) {
  sim.clkLevel = i % 2;
  recordWaveSample(false);
}
sim.clkLevel = 0;

let clockTimerId = null;

function startClockTimer() {
  if (clockTimerId) clearInterval(clockTimerId);
  const halfPeriodMs = Math.max(180, Math.round(500 / sim.freqHz));
  clockTimerId = setInterval(() => {
    if (!sim.isRunning) return;
    toggleClockEdge();
  }, halfPeriodMs);
}

function toggleClockEdge() {
  if (sim.clkLevel === 0) {
    sim.clkLevel = 1;
    sim.cycleCount += 1;
    sim.simTimeNs += Math.round(500 / sim.freqHz);
    executeRisingEdge();
    recordWaveSample(true);
  } else {
    sim.clkLevel = 0;
    sim.simTimeNs += Math.round(500 / sim.freqHz);
    recordWaveSample(false);
  }
  updateAllUI();
}

function manualClockEdge() {
  sim.clkLevel = 1;
  sim.cycleCount += 1;
  sim.simTimeNs += 10;
  executeRisingEdge();
  recordWaveSample(true);
  updateAllUI();

  setTimeout(() => {
    if (!sim.isRunning) {
      sim.clkLevel = 0;
      recordWaveSample(false);
      updateAllUI();
    }
  }, 180);
}

function executeRisingEdge() {
  const prevState = sim.currentState;
  const next = computeNextState();
  sim.currentState = next;

  if (sim.currentState === 'WALK') {
    sim.pedReq = 0;
  }

  const st = STATES[sim.currentState];
  appendSimLog(
    `t=${sim.simTimeNs}ns | ↑CLK | rst=${sim.reset} ${sim.extensionMode ? `ped=${sim.pedReq} ` : ''}| ${prevState} -> ${sim.currentState} (${st.code}) | R=${st.r} Y=${st.y} G=${st.g}${sim.extensionMode ? ` W=${st.w}` : ''}`
  );
}

function pressReset(isPressed) {
  sim.reset = isPressed ? 1 : 0;
  if (isPressed) {
    sim.currentState = 'GREEN';
    sim.pedReq = 0;
    recordWaveSample(false);
    appendSimLog(`t=${sim.simTimeNs}ns | ! RESET=1 asserted -> State forced to GREEN (2'b00)`);
  }
  updateAllUI();
}

function triggerPedRequest() {
  if (!sim.extensionMode) return;
  sim.pedReq = sim.pedReq === 1 ? 0 : 1;
  appendSimLog(`t=${sim.simTimeNs}ns | * PED_REQ toggled to ${sim.pedReq} (will enter WALK after RED)`);
  updateAllUI();
}

function toggleClockRun() {
  sim.isRunning = !sim.isRunning;
  const btn = document.getElementById('btn-play-pause');
  const icon = document.getElementById('play-icon');
  const label = document.getElementById('play-label');
  if (sim.isRunning) {
    icon.textContent = '❚❚';
    label.textContent = 'CLK RUNNING';
    btn.className = 'hw-btn px-3 sm:px-3.5 py-2 rounded-xl bg-[#304B8E] hover:bg-[#24396E] border border-[#4688BD] text-[#F0EFE0] font-mono text-xs font-semibold flex items-center gap-2 shadow-sm';
  } else {
    icon.textContent = '▶';
    label.textContent = 'CLK PAUSED';
    btn.className = 'hw-btn px-3 sm:px-3.5 py-2 rounded-xl bg-[#4688BD] hover:bg-[#304B8E] border border-[#304B8E] text-[#F0EFE0] font-mono text-xs font-semibold flex items-center gap-2 shadow-sm';
  }
}

function updateClockFreq(val) {
  sim.freqHz = parseFloat(val);
  document.getElementById('clk-freq-val').textContent = `${sim.freqHz.toFixed(1)} Hz`;
  startClockTimer();
}

function toggleExtensionMode(enabled) {
  sim.extensionMode = enabled;
  sim.pedReq = 0;
  if (!enabled && sim.currentState === 'WALK') {
    sim.currentState = 'GREEN';
  }
  document.getElementById('btn-ped-req').classList.toggle('hidden', !enabled);
  document.getElementById('bus-w-wrap').classList.toggle('hidden', !enabled);
  document.getElementById('th-walk-col').classList.toggle('hidden', !enabled);

  if (window.threeSceneRefs && window.threeSceneRefs.walkHousingGroup) {
    window.threeSceneRefs.walkHousingGroup.visible = enabled;
    window.threeSceneRefs.pedBtnGroup.visible = enabled;
  }

  appendSimLog(`=== Mode switched: ${enabled ? 'Section 10 Extension (4-State with WALK)' : 'Standard 3-State FSM (GREEN -> YELLOW -> RED)'} ===`);
  renderVerilogCode();
  updateAllUI();
}

// =========================================================================
// 4. VERILOG RTL & TESTBENCH RENDERER + LIVE LINE HIGHLIGHTING
// =========================================================================
function getVerilogLines() {
  if (sim.activeCodeTab === 'tb') {
    return [
      { code: '`timescale 1ns / 1ps', tag: '' },
      { code: 'module tb_traffic_light;', tag: '' },
      { code: '  reg clk, reset' + (sim.extensionMode ? ', ped_req;' : ';'), tag: '' },
      { code: '  wire red, yellow, green' + (sim.extensionMode ? ', walk;' : ';'), tag: '' },
      { code: '', tag: '' },
      { code: '  // Instantiate Unit Under Test (UUT)', tag: '' },
      { code: '  traffic_light_fsm uut (', tag: '' },
      { code: '    .clk(clk), .reset(reset),' + (sim.extensionMode ? ' .ped_req(ped_req),' : ''), tag: '' },
      { code: '    .red(red), .yellow(yellow), .green(green)' + (sim.extensionMode ? ', .walk(walk)' : ''), tag: '' },
      { code: '  );', tag: '' },
      { code: '', tag: '' },
      { code: '  // 10ns period clock generator', tag: '' },
      { code: '  always #5 clk = ~clk;', tag: 'clk' },
      { code: '', tag: '' },
      { code: '  initial begin', tag: '' },
      { code: '    $monitor("t=%0t | rst=%b | R=%b Y=%b G=%b", $time, reset, red, yellow, green);', tag: '' },
      { code: '    clk = 0; reset = 1;' + (sim.extensionMode ? ' ped_req = 0;' : ''), tag: 'rst' },
      { code: '    #12 reset = 0; // Release reset -> starts in GREEN', tag: '' },
      { code: sim.extensionMode ? '    #25 ped_req = 1; // Request pedestrian WALK' : '    #60 $finish;   // Observe GREEN -> YELLOW -> RED -> GREEN', tag: '' },
      { code: sim.extensionMode ? '    #50 $finish;' : '  end', tag: '' },
      { code: sim.extensionMode ? '  end' : 'endmodule', tag: '' },
      ...(sim.extensionMode ? [{ code: 'endmodule', tag: '' }] : [])
    ];
  }

  if (!sim.extensionMode) {
    return [
      { code: 'module traffic_light_fsm (', tag: '' },
      { code: '    input  wire clk,', tag: '' },
      { code: '    input  wire reset,', tag: '' },
      { code: '    output reg  red,', tag: '' },
      { code: '    output reg  yellow,', tag: '' },
      { code: '    output reg  green', tag: '' },
      { code: ');', tag: '' },
      { code: '    // State encoding using localparam constants', tag: '' },
      { code: "    localparam GREEN  = 2'b00,", tag: '' },
      { code: "               YELLOW = 2'b01,", tag: '' },
      { code: "               RED    = 2'b10;", tag: '' },
      { code: '', tag: '' },
      { code: '    reg [1:0] current_state, next_state;', tag: '' },
      { code: '', tag: '' },
      { code: '    // 1. Sequential State Register (D Flip-Flops)', tag: '' },
      { code: '    always @(posedge clk) begin', tag: 'seq' },
      { code: '        if (reset)', tag: 'rst' },
      { code: '            current_state <= GREEN;', tag: 'rst' },
      { code: '        else', tag: '' },
      { code: '            current_state <= next_state;', tag: 'seq' },
      { code: '    end', tag: '' },
      { code: '', tag: '' },
      { code: '    // 2. Combinational Next-State & Output Decoder', tag: '' },
      { code: '    always @(*) begin', tag: '' },
      { code: '        red = 0; yellow = 0; green = 0; // Prevent latches', tag: 'default' },
      { code: '        case (current_state)', tag: '' },
      { code: '            GREEN:  begin green  = 1; next_state = YELLOW; end', tag: 'GREEN' },
      { code: '            YELLOW: begin yellow = 1; next_state = RED;    end', tag: 'YELLOW' },
      { code: '            RED:    begin red    = 1; next_state = GREEN;  end', tag: 'RED' },
      { code: '            default: begin green = 1; next_state = GREEN;  end', tag: '' },
      { code: '        endcase', tag: '' },
      { code: '    end', tag: '' },
      { code: 'endmodule', tag: '' }
    ];
  } else {
    return [
      { code: '// Section 10 Extension Challenge: Pedestrian WALK State', tag: '' },
      { code: 'module traffic_light_fsm_ext (', tag: '' },
      { code: '    input  wire clk, reset, ped_req,', tag: '' },
      { code: '    output reg  red, yellow, green, walk', tag: '' },
      { code: ');', tag: '' },
      { code: "    localparam GREEN  = 2'b00, YELLOW = 2'b01,", tag: '' },
      { code: "               RED    = 2'b10, WALK   = 2'b11;", tag: '' },
      { code: '', tag: '' },
      { code: '    reg [1:0] current_state, next_state;', tag: '' },
      { code: '', tag: '' },
      { code: '    always @(posedge clk) begin', tag: 'seq' },
      { code: '        if (reset) current_state <= GREEN;', tag: 'rst' },
      { code: '        else       current_state <= next_state;', tag: 'seq' },
      { code: '    end', tag: '' },
      { code: '', tag: '' },
      { code: '    always @(*) begin', tag: '' },
      { code: '        red = 0; yellow = 0; green = 0; walk = 0;', tag: 'default' },
      { code: '        case (current_state)', tag: '' },
      { code: '            GREEN:  begin green  = 1; next_state = YELLOW; end', tag: 'GREEN' },
      { code: '            YELLOW: begin yellow = 1; next_state = RED;    end', tag: 'YELLOW' },
      { code: '            RED:    begin red    = 1; next_state = ped_req ? WALK : GREEN; end', tag: 'RED' },
      { code: '            WALK:   begin red    = 1; walk = 1; next_state = GREEN; end', tag: 'WALK' },
      { code: '            default: begin green = 1; next_state = GREEN; end', tag: '' },
      { code: '        endcase', tag: '' },
      { code: '    end', tag: '' },
      { code: 'endmodule', tag: '' }
    ];
  }
}

function escapeHtml(str) {
  return str.replace(/&/g, '&').replace(/</g, '<').replace(/>/g, '>');
}

function syntaxHighlightVerilog(line) {
  let html = escapeHtml(line);
  if (html.trim().startsWith('//')) {
    return `<span class="text-[#83D7EA]/75 italic">${html}</span>`;
  }
  html = html.replace(/\b(module|endmodule|input|output|wire|reg|localparam|always|posedge|begin|end|if|else|case|endcase|default|initial)\b/g, '<span class="text-[#83D7EA] font-bold">$1</span>');
  html = html.replace(/\b(2'b[01]+|\d+)\b/g, '<span class="text-[#F0EFE0] underline decoration-[#83D7EA]/60">$1</span>');
  html = html.replace(/\b(GREEN|YELLOW|RED|WALK)\b/g, '<span class="text-[#83D7EA] font-bold">$1</span>');
  return html;
}

function renderVerilogCode() {
  const container = document.getElementById('verilog-code-view');
  const lines = getVerilogLines();
  container.innerHTML = lines.map((item, idx) => {
    let activeClass = '';
    if (sim.reset === 1 && item.tag === 'rst') {
      activeClass = 'active-exec';
    } else if (item.tag === sim.currentState) {
      activeClass = `active-${sim.currentState.toLowerCase()}`;
    }
    return `<div class="verilog-line ${activeClass} px-2 py-0.5 rounded-r flex items-center gap-3">
      <span class="text-[#83D7EA]/60 select-none w-5 text-right text-[10px]">${idx + 1}</span>
      <pre class="whitespace-pre text-[#F0EFE0]">${syntaxHighlightVerilog(item.code)}</pre>
    </div>`;
  }).join('');
}

function switchCodeTab(tab) {
  sim.activeCodeTab = tab;
  document.getElementById('code-tab-rtl').className = tab === 'rtl'
    ? 'text-[#83D7EA] font-bold border-b-2 border-[#83D7EA] pb-0.5'
    : 'text-[#F0EFE0]/80 hover:text-[#83D7EA] pb-0.5';
  document.getElementById('code-tab-tb').className = tab === 'tb'
    ? 'text-[#83D7EA] font-bold border-b-2 border-[#83D7EA] pb-0.5'
    : 'text-[#F0EFE0]/80 hover:text-[#83D7EA] pb-0.5';
  renderVerilogCode();
}

function copyVerilogCode(which) {
  const prevTab = sim.activeCodeTab;
  sim.activeCodeTab = which;
  const rawText = getVerilogLines().map(l => l.code).join('\n');
  sim.activeCodeTab = prevTab;

  const textarea = document.createElement('textarea');
  textarea.value = rawText;
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);

  showToast(which === 'rtl' ? 'Copied traffic_light_fsm.v to clipboard!' : 'Copied tb_traffic_light.v testbench!');
}

// =========================================================================
// 5. STATE TRANSITION TABLE & SIMULATION CONSOLE
// =========================================================================
function renderStateTable() {
  const tbody = document.getElementById('state-table-body');
  const rows = [
    {
      curr: 'GREEN', code: "2'b00", next: 'YELLOW', r: 0, y: 0, g: 1, w: 0,
      badge: 'bg-[#16A34A] text-white border-[#15803D]',
      rowActive: 'bg-[#16A34A]/15'
    },
    {
      curr: 'YELLOW', code: "2'b01", next: 'RED', r: 0, y: 1, g: 0, w: 0,
      badge: 'bg-[#F59E0B] text-[#1E293B] border-[#D97706]',
      rowActive: 'bg-[#F59E0B]/15'
    },
    {
      curr: 'RED', code: "2'b10", next: sim.extensionMode ? (sim.pedReq ? 'WALK' : 'GREEN / WALK') : 'GREEN', r: 1, y: 0, g: 0, w: 0,
      badge: 'bg-[#DC2626] text-white border-[#B91C1C]',
      rowActive: 'bg-[#DC2626]/15'
    }
  ];
  if (sim.extensionMode) {
    rows.push({
      curr: 'WALK', code: "2'b11", next: 'GREEN', r: 1, y: 0, g: 0, w: 1,
      badge: 'bg-[#0284C7] text-white border-[#0369A1]',
      rowActive: 'bg-[#0284C7]/15'
    });
  }

  tbody.innerHTML = rows.map(row => {
    const isCurrent = sim.currentState === row.curr;
    return `<tr class="${isCurrent ? row.rowActive : 'hover:bg-[#4688BD]/10'} transition-colors">
      <td class="py-2 px-3 flex items-center gap-2">
        <span class="w-2 h-2 rounded-full ${isCurrent ? 'bg-[#304B8E] dark:bg-[#83D7EA]' : 'bg-transparent'}"></span>
        <span class="px-1.5 py-0.5 rounded text-[11px] font-bold border ${row.badge}">${row.curr}</span>
        <span class="theme-text-secondary font-semibold text-[10px]">${row.code}</span>
      </td>
      <td class="py-2 px-3 theme-text-primary font-semibold">${row.next}</td>
      <td class="py-2 px-2 text-center font-bold ${row.r ? 'text-[#B91C1C] bg-[#FEE2E2] rounded' : 'text-[#4688BD]/50'}">${row.r}</td>
      <td class="py-2 px-2 text-center font-bold ${row.y ? 'text-[#B45309] bg-[#FEF3C7] rounded' : 'text-[#4688BD]/50'}">${row.y}</td>
      <td class="py-2 px-2 text-center font-bold ${row.g ? 'text-[#15803D] bg-[#DCFCE7] rounded' : 'text-[#4688BD]/50'}">${row.g}</td>
      ${sim.extensionMode ? `<td class="py-2 px-2 text-center font-bold ${row.w ? 'text-[#0369A1] bg-[#E0F2FE] rounded' : 'text-[#4688BD]/50'}">${row.w}</td>` : ''}
    </tr>`;
  }).join('');
}

function appendSimLog(text) {
  const consoleEl = document.getElementById('sim-console');
  const div = document.createElement('div');
  div.className = 'border-b border-[#4688BD]/40 pb-0.5 leading-snug';
  if (text.includes('GREEN') || text.includes('WALK')) div.classList.add('text-[#83D7EA]', 'font-semibold');
  else div.classList.add('text-[#F0EFE0]');
  div.textContent = text;
  consoleEl.appendChild(div);
  while (consoleEl.children.length > 40) {
    consoleEl.removeChild(consoleEl.firstChild);
  }
  consoleEl.scrollTop = consoleEl.scrollHeight;
}

function clearSimLog() {
  document.getElementById('sim-console').innerHTML = '';
}

// =========================================================================
// 6. 2D SCHEMATIC, FSM GRAPH & WAVEFORM CANVAS UPDATES
// =========================================================================
function update2DSchematicAndFSM() {
  const st = STATES[sim.currentState];
  const nextStName = computeNextState();
  const nextSt = STATES[nextStName];

  const clkWire = document.getElementById('wire-clk');
  const clkLed = document.getElementById('svg-clk-led');
  clkWire.setAttribute('stroke', sim.clkLevel ? '#83D7EA' : '#4688BD');
  clkWire.setAttribute('stroke-width', sim.clkLevel ? '2.8' : '2');
  clkWire.classList.toggle('wire-active', sim.clkLevel === 1);
  clkLed.setAttribute('fill', sim.clkLevel ? '#83D7EA' : '#4688BD');

  const rstWire = document.getElementById('wire-rst');
  document.getElementById('svg-rst-val').textContent = `Active-High: ${sim.reset}`;
  rstWire.setAttribute('stroke', sim.reset ? '#83D7EA' : '#4688BD');
  rstWire.setAttribute('stroke-width', sim.reset ? '2.8' : '2');
  rstWire.classList.toggle('wire-active', sim.reset === 1);

  const pedGroup = document.getElementById('svg-ped-group');
  const walkChannel = document.getElementById('svg-walk-channel');
  pedGroup.setAttribute('opacity', sim.extensionMode ? '1' : '0.35');
  document.getElementById('svg-ped-val').textContent = sim.extensionMode ? `PED_REQ = ${sim.pedReq}` : 'Sec.10: OFF';
  walkChannel.setAttribute('opacity', sim.extensionMode ? '1' : '0.3');

  document.getElementById('svg-curr-bin').textContent = `Q[1:0] = ${st.code}`;
  const currNameEl = document.getElementById('svg-curr-name');
  currNameEl.textContent = st.name;
  const dffTextColors = {
    GREEN: '#16A34A',
    YELLOW: '#D97706',
    RED: '#DC2626',
    WALK: '#0284C7'
  };
  currNameEl.setAttribute('fill', dffTextColors[st.name] || '#304B8E');

  const nextTxtEl = document.getElementById('svg-next-state-txt');
  nextTxtEl.textContent = `${nextSt.code} (${nextSt.name})`;

  const decEq = document.getElementById('svg-decoder-eq');
  decEq.textContent = st.w ? 'RED=1, WALK=1' : `${st.name} = 1'b1`;

  const setLedChannel = (idWire1, idWire2, idLed, isOn, activeHex, offWireHex, offLedFill, strokeHex) => {
    const w1 = document.getElementById(idWire1);
    const w2 = document.getElementById(idWire2);
    const led = document.getElementById(idLed);
    if (w1) {
      w1.setAttribute('stroke', isOn ? activeHex : offWireHex);
      w1.setAttribute('stroke-width', isOn ? '2.8' : '2');
      w1.classList.toggle('wire-active', Boolean(isOn));
    }
    if (w2) {
      w2.setAttribute('stroke', isOn ? activeHex : offWireHex);
      w2.setAttribute('stroke-width', isOn ? '2.8' : '2');
    }
    if (led) {
      led.setAttribute('fill', isOn ? activeHex : offLedFill);
      led.setAttribute('stroke', strokeHex);
      led.setAttribute('stroke-width', isOn ? '2.4' : '1.6');
    }
  };

  setLedChannel('wire-out-r', 'wire-led-r', 'svg-led-r', st.r, '#EF4444', '#8B1E1E', '#5C242B', '#991B1B');
  setLedChannel('wire-out-y', 'wire-led-y', 'svg-led-y', st.y, '#FACC15', '#9A6708', '#5E4D1D', '#A16207');
  setLedChannel('wire-out-g', 'wire-led-g', 'svg-led-g', st.g, '#22C55E', '#166534', '#1E4D33', '#15803D');
  setLedChannel('wire-out-w', 'wire-led-w', 'svg-led-w', st.w, '#38BDF8', '#0284C7', '#1E3A5F', '#0369A1');

  document.getElementById('fsm-mode-badge').textContent = sim.extensionMode ? '4-STATE EXT' : '3-STATE';
  document.getElementById('fsm-node-walk-group').setAttribute('opacity', sim.extensionMode ? '1' : '0.28');
  document.getElementById('fsm-walk-edges').setAttribute('opacity', sim.extensionMode ? '1' : '0.25');

  const fsmPalette = {
    green:  { activeFill: '#16A34A', activeStroke: '#14532D', activeT1: '#FFFFFF', activeT2: '#DCFCE7', offFill: '#236B3B', offStroke: '#14532D', offT1: '#DCFCE7', offT2: '#BBF7D0' },
    yellow: { activeFill: '#F59E0B', activeStroke: '#78350F', activeT1: '#1E293B', activeT2: '#451A03', offFill: '#9A6708', offStroke: '#78350F', offT1: '#FEF3C7', offT2: '#FDE68A' },
    red:    { activeFill: '#DC2626', activeStroke: '#450A0A', activeT1: '#FFFFFF', activeT2: '#FEE2E2', offFill: '#8B1E1E', offStroke: '#450A0A', offT1: '#FEE2E2', offT2: '#FECACA' },
    walk:   { activeFill: '#0284C7', activeStroke: '#0C4A6E', activeT1: '#FFFFFF', activeT2: '#E0F2FE', offFill: '#1E4E79', offStroke: '#0C4A6E', offT1: '#E0F2FE', offT2: '#BAE6FD' }
  };

  const highlightNode = (prefix, active) => {
    const pal = fsmPalette[prefix];
    const circle = document.getElementById(`fsm-node-${prefix}`);
    const t1 = document.getElementById(`fsm-txt-${prefix}-1`);
    const t2 = document.getElementById(`fsm-txt-${prefix}-2`);
    circle.setAttribute('fill', active ? pal.activeFill : pal.offFill);
    circle.setAttribute('stroke', active ? pal.activeStroke : pal.offStroke);
    circle.setAttribute('stroke-width', active ? '3.5' : '2');
    if (t1) t1.setAttribute('fill', active ? pal.activeT1 : pal.offT1);
    if (t2) t2.setAttribute('fill', active ? pal.activeT2 : pal.offT2);
  };
  highlightNode('green',  sim.currentState === 'GREEN');
  highlightNode('yellow', sim.currentState === 'YELLOW');
  highlightNode('red',    sim.currentState === 'RED');
  highlightNode('walk',   sim.currentState === 'WALK');
}

function drawWaveformCanvas() {
  const canvas = document.getElementById('waveform-canvas');
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  if (canvas.width !== Math.floor(rect.width * dpr) || canvas.height !== Math.floor(rect.height * dpr)) {
    canvas.width = Math.floor(rect.width * dpr);
    canvas.height = Math.floor(rect.height * dpr);
  }

  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(dpr, dpr);
  const W = rect.width;
  const H = rect.height;

  ctx.fillStyle = '#304B8E';
  ctx.fillRect(0, 0, W, H);

  const channels = [
    { label: 'CLK', key: 'clk', color: '#83D7EA' },
    { label: 'RST', key: 'rst', color: '#F0EFE0' },
    { label: 'RED', key: 'r',   color: '#EF4444' },
    { label: 'YEL', key: 'y',   color: '#FACC15' },
    { label: 'GRN', key: 'g',   color: '#22C55E' },
  ];
  if (sim.extensionMode) {
    channels.push({ label: 'WLK', key: 'w', color: '#38BDF8' });
  }

  const labelColW = 38;
  const plotW = W - labelColW - 8;
  const rowH = H / channels.length;
  const samples = sim.waveHistory;
  const stepW = plotW / Math.max(1, sim.maxWaveSamples - 1);

  samples.forEach((s, idx) => {
    const x = labelColW + idx * stepW;
    if (s.rising) {
      ctx.strokeStyle = 'rgba(131, 215, 234, 0.35)';
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  });

  channels.forEach((ch, rIdx) => {
    const yTop = rIdx * rowH + 5;
    const yBot = (rIdx + 1) * rowH - 5;

    ctx.strokeStyle = 'rgba(70, 136, 189, 0.45)';
    ctx.beginPath();
    ctx.moveTo(0, (rIdx + 1) * rowH);
    ctx.lineTo(W, (rIdx + 1) * rowH);
    ctx.stroke();

    ctx.fillStyle = ch.color;
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    ctx.fillText(ch.label, 6, (yTop + yBot) / 2 + 3.5);

    if (samples.length < 2) return;

    ctx.strokeStyle = ch.color;
    ctx.lineWidth = 2;
    ctx.beginPath();

    for (let i = 0; i < samples.length; i++) {
      const val = samples[i][ch.key] ? 1 : 0;
      const x = labelColW + i * stepW;
      const y = val ? yTop : yBot;

      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        const prevVal = samples[i - 1][ch.key] ? 1 : 0;
        const prevY = prevVal ? yTop : yBot;
        ctx.lineTo(x, prevY);
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  });

  ctx.restore();
}

// =========================================================================
// 7. THREE.JS INTERACTIVE 3D HARDWARE WORKBENCH & INTERSECTION SCENE
// =========================================================================
window.threeSceneRefs = {};

function initThreeJS() {
  const container = document.getElementById('three-container');
  const canvas = document.getElementById('three-canvas');
  if (!container || !canvas || typeof THREE === 'undefined') return;

  const scene = new THREE.Scene();
  const initialBackdrop = isDarkMode ? 0x0B1120 : 0xF0EFE0;
  scene.background = new THREE.Color(initialBackdrop);
  scene.fog = new THREE.FogExp2(initialBackdrop, 0.018);

  const camera = new THREE.PerspectiveCamera(42, container.clientWidth / container.clientHeight, 0.1, 100);
  camera.position.set(7.8, 6.8, 8.8);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // Neutral studio lighting so Green/Yellow/Red lenses render purely
  const ambientLight = new THREE.AmbientLight(0xFFFDF7, 0.9);
  scene.add(ambientLight);

  const keyLight = new THREE.DirectionalLight(0xFFFFFF, 0.95);
  keyLight.position.set(8, 14, 9);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.width = 1024;
  keyLight.shadow.mapSize.height = 1024;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xFFFDF7, 0.45);
  rimLight.position.set(-9, 6, -7);
  scene.add(rimLight);

  // Workbench Mat & Grid
  const matGeo = new THREE.BoxGeometry(16, 0.25, 11);
  const matMat = new THREE.MeshStandardMaterial({ color: isDarkMode ? 0x162035 : 0xE5E3CE, roughness: 0.85, metalness: 0.05 });
  const workbench = new THREE.Mesh(matGeo, matMat);
  workbench.position.y = -0.15;
  workbench.receiveShadow = true;
  scene.add(workbench);

  const gridHelper = new THREE.GridHelper(15, 30, 0x4688BD, 0x83D7EA);
  gridHelper.position.y = -0.02;
  scene.add(gridHelper);

  const interactables = [];
  function registerInteractive(mesh, tag, title, desc, actionFn = null) {
    mesh.userData = { tag, title, desc, actionFn };
    interactables.push(mesh);
  }

  // A. PRINTED CIRCUIT BOARD (PCB) ASSEMBLY (Classic Solder-Mask Green)
  const pcbGroup = new THREE.Group();
  pcbGroup.position.set(-1.6, 0, 0.4);
  scene.add(pcbGroup);

  const pcbBoard = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 0.16, 5.2),
    new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.38, metalness: 0.12 })
  );
  pcbBoard.position.y = 0.08;
  pcbBoard.castShadow = true;
  pcbBoard.receiveShadow = true;
  pcbGroup.add(pcbBoard);
  registerInteractive(pcbBoard, 'PCB SUBSTRATE', 'Custom FSM Controller PCB', 'Classic green FR4 board routing CLK, RESET, state bus, and 220Ω LED current-limiting outputs.');

  const silkEdgeMat = new THREE.MeshStandardMaterial({ color: 0xF0EFE0, roughness: 0.5 });
  const silkTop = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.015, 0.05), silkEdgeMat);
  silkTop.position.set(0, 0.165, -2.42);
  pcbGroup.add(silkTop);
  const silkBot = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.015, 0.05), silkEdgeMat);
  silkBot.position.set(0, 0.165, 2.42);
  pcbGroup.add(silkBot);

  [[-3.3, -2.3], [3.3, -2.3], [-3.3, 2.3], [3.3, 2.3]].forEach(([sx, sz]) => {
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.24, 16),
      new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.7, roughness: 0.25 })
    );
    post.position.set(sx, 0.12, sz);
    pcbGroup.add(post);
  });

  const blackComponentMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.42, metalness: 0.18 });
  const silverLeadMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.8, roughness: 0.22 });

  // 1. 555 Clock Generator IC
  const clkIc = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.28, 0.85), blackComponentMat);
  clkIc.position.set(-2.3, 0.3, -1.2);
  clkIc.castShadow = true;
  pcbGroup.add(clkIc);
  registerInteractive(clkIc, 'U1 · CLOCK GEN', '555 Timer / Square-Wave Oscillator', 'Generates CLK pulses. Rising edges (posedge CLK) trigger state transitions in the D Flip-Flops.', () => manualClockEdge());

  const clkLedMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.9 });
  const clkLed3D = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 16), clkLedMat);
  clkLed3D.position.set(-2.3, 0.46, -0.55);
  pcbGroup.add(clkLed3D);

  // 2. Tactile RESET Pushbutton (SW1)
  const rstBase = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.2, 0.85), blackComponentMat);
  rstBase.position.set(-2.3, 0.26, 0.85);
  pcbGroup.add(rstBase);

  const rstPlunger = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.28, 0.24, 20),
    new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.35, metalness: 0.15 })
  );
  rstPlunger.position.set(-2.3, 0.44, 0.85);
  rstPlunger.castShadow = true;
  pcbGroup.add(rstPlunger);
  registerInteractive(rstPlunger, 'SW1 · INPUT', 'Active-High RESET Tactile Switch', 'Click to pulse RESET=1 and synchronously force current_state back to GREEN (2\'b00).', () => {
    pressReset(true);
    setTimeout(() => pressReset(false), 260);
  });

  // Optional Pedestrian Request Pushbutton (SW2)
  const pedBtnGroup = new THREE.Group();
  pedBtnGroup.position.set(-2.3, 0, 1.95);
  pedBtnGroup.visible = false;
  pcbGroup.add(pedBtnGroup);

  const pedBase = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.18, 0.75), blackComponentMat);
  pedBase.position.y = 0.25;
  pedBtnGroup.add(pedBase);

  const pedPlunger = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.26, 0.22, 20),
    new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.35 })
  );
  pedPlunger.position.y = 0.42;
  pedBtnGroup.add(pedPlunger);
  registerInteractive(pedPlunger, 'SW2 · SEC.10 INPUT', 'Pedestrian Request (PED_REQ)', 'Click to request pedestrian WALK phase after RED.', () => triggerPedRequest());

  // 3. 2-Bit State Register (U2)
  const dffIc = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.32, 1.5), blackComponentMat);
  dffIc.position.set(-0.35, 0.32, -0.1);
  dffIc.castShadow = true;
  pcbGroup.add(dffIc);
  registerInteractive(dffIc, 'U2 · STATE REG', '2-Bit D Flip-Flop Register (DFF[1:0])', 'Stores current_state[1:0] (00=GREEN, 01=YELLOW, 10=RED, 11=WALK) updated on posedge CLK.');

  for (let i = -3; i <= 3; i++) {
    const pinL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.07), silverLeadMat);
    pinL.position.set(-1.05, 0.22, -0.1 + i * 0.2);
    pcbGroup.add(pinL);
    const pinR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.07), silverLeadMat);
    pinR.position.set(0.35, 0.22, -0.1 + i * 0.2);
    pcbGroup.add(pinR);
  }

  // 4. Combinational Logic Decoder (U3)
  const fpgaIc = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.32, 1.65), blackComponentMat);
  fpgaIc.position.set(1.55, 0.32, -0.1);
  fpgaIc.castShadow = true;
  pcbGroup.add(fpgaIc);
  registerInteractive(fpgaIc, 'U3 · LOGIC DECODER', 'Combinational Output & Next-State Logic', 'Implements Verilog always @(*) case decoder driving RED, YELLOW, GREEN, and next_state.');

  // 5. Current-Limiting Resistors (R1-R4 · 220Ω) + PCB Traces
  const resistorPositions = [
    { z: -1.35, label: 'R1 (220Ω · RED)',    activeColor: 0xef4444 },
    { z: -0.45, label: 'R2 (220Ω · YELLOW)', activeColor: 0xfacc15 },
    { z:  0.45, label: 'R3 (220Ω · GREEN)',  activeColor: 0x22c55e },
    { z:  1.35, label: 'R4 (220Ω · WALK)',   activeColor: 0x38bdf8 }
  ];

  const traceMaterials = {};
  resistorPositions.forEach((item, idx) => {
    const key = ['r', 'y', 'g', 'w'][idx];
    const tMat = new THREE.MeshStandardMaterial({
      color: 0x166534,
      emissive: item.activeColor,
      emissiveIntensity: 0.05,
      roughness: 0.3
    });
    traceMaterials[key] = tMat;

    const traceMesh = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.03, 0.08), tMat);
    traceMesh.position.set(2.75, 0.17, item.z);
    pcbGroup.add(traceMesh);

    const resLead = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.85, 10), silverLeadMat);
    resLead.rotation.z = Math.PI / 2;
    resLead.position.set(2.85, 0.24, item.z);
    pcbGroup.add(resLead);

    const resBody = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.52, 14), blackComponentMat);
    resBody.rotation.z = Math.PI / 2;
    resBody.position.set(2.85, 0.27, item.z);
    resBody.castShadow = true;
    pcbGroup.add(resBody);
    registerInteractive(resBody, item.label, '220Ω Current-Limiting Resistor', 'Limits LED forward current from the FPGA output pin to protect the traffic signal LEDs.');
  });

  const clkTraceMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x22c55e, emissiveIntensity: 0.25 });
  const clkTrace = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.03, 0.08), clkTraceMat);
  clkTrace.position.set(-1.35, 0.17, -0.8);
  pcbGroup.add(clkTrace);

  const busTraceMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x22c55e, emissiveIntensity: 0.55 });
  const busTrace = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.03, 0.14), busTraceMat);
  busTrace.position.set(0.6, 0.17, -0.1);
  pcbGroup.add(busTrace);

  // B. 3D MINIATURE STREET INTERSECTION & TRAFFIC SIGNAL HEAD (Matte Black)
  const streetGroup = new THREE.Group();
  streetGroup.position.set(4.3, 0, -0.3);
  scene.add(streetGroup);

  const asphalt = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, 0.2, 5.4),
    new THREE.MeshStandardMaterial({ color: 0x181a1f, roughness: 0.85, metalness: 0.05 })
  );
  asphalt.position.y = 0.1;
  asphalt.receiveShadow = true;
  streetGroup.add(asphalt);

  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: 0.4 });
  for (let s = -1.2; s <= 1.2; s += 0.6) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 1.1), stripeMat);
    stripe.position.set(s, 0.21, 1.55);
    streetGroup.add(stripe);
  }

  const blackHousingMat = new THREE.MeshStandardMaterial({ color: 0x121417, roughness: 0.42, metalness: 0.22 });
  const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.18, 20), blackHousingMat);
  flange.position.set(0, 0.28, -1.3);
  streetGroup.add(flange);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 4.6, 20), blackHousingMat);
  pole.position.set(0, 2.5, -1.3);
  pole.castShadow = true;
  streetGroup.add(pole);

  const housing = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.95, 0.95), blackHousingMat);
  housing.position.set(0, 3.55, -0.85);
  housing.castShadow = true;
  streetGroup.add(housing);
  registerInteractive(housing, 'SIGNAL HEAD', '3-Aspect Traffic Light Housing', 'Matte black housing displays pure Red (STOP), Yellow (CAUTION), and Green (GO) optical LED modules.');

  function createSignalLens(yOffset, offColorHex, onColorHex, label, desc) {
    const lensMat = new THREE.MeshStandardMaterial({
      color: offColorHex,
      emissive: onColorHex,
      emissiveIntensity: 0.04,
      roughness: 0.18,
      metalness: 0.05
    });
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.31, 24, 24), lensMat);
    lens.scale.set(1, 1, 0.45);
    lens.position.set(0, yOffset, -0.36);
    streetGroup.add(lens);
    registerInteractive(lens, label, `${label} Signal LED`, desc);

    const hood = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.36, 0.35, 20, 1, true, 0, Math.PI),
      blackHousingMat
    );
    hood.rotation.z = Math.PI / 2;
    hood.rotation.y = Math.PI / 2;
    hood.position.set(0, yOffset + 0.04, -0.26);
    streetGroup.add(hood);

    return lensMat;
  }

  const redLensMat = createSignalLens(4.45, 0x2a0a0a, 0xef4444, 'RED LED', 'Active when current_state == RED (2\'b10) or WALK (2\'b11).');
  const yelLensMat = createSignalLens(3.55, 0x2b2108, 0xfacc15, 'YELLOW LED', 'Active when current_state == YELLOW (2\'b01).');
  const grnLensMat = createSignalLens(2.65, 0x0a2613, 0x22c55e, 'GREEN LED', 'Active when current_state == GREEN (2\'b00).');

  // Pedestrian WALK Signal Auxiliary Box
  const walkHousingGroup = new THREE.Group();
  walkHousingGroup.position.set(-0.95, 2.35, -0.95);
  walkHousingGroup.visible = false;
  streetGroup.add(walkHousingGroup);

  const walkBox = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.85, 0.65), blackHousingMat);
  walkHousingGroup.add(walkBox);

  const walkLensMat = new THREE.MeshStandardMaterial({
    color: 0x0c1d29,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.04,
    roughness: 0.2
  });
  const walkLens = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.54, 0.1), walkLensMat);
  walkLens.position.set(0, 0, 0.32);
  walkHousingGroup.add(walkLens);
  registerInteractive(walkLens, 'WALK SIGNAL', 'Pedestrian WALK Indicator (Sec. 10)', 'Illuminates during WALK state (2\'b11) while vehicle RED remains asserted.');

  const signalGlowLight = new THREE.PointLight(0x22c55e, 1.4, 7);
  signalGlowLight.position.set(0, 3.2, 0.5);
  streetGroup.add(signalGlowLight);

  window.threeSceneRefs = {
    camera,
    scene,
    renderer,
    workbenchMat: matMat,
    clkLedMat,
    clkTraceMat,
    rstPlunger,
    redLensMat,
    yelLensMat,
    grnLensMat,
    walkLensMat,
    walkHousingGroup,
    pedBtnGroup,
    traceMaterials,
    signalGlowLight,
    targetLookAt: new THREE.Vector3(0.4, 1.1, 0),
    spherical: { radius: 13.2, theta: 0.62, phi: 0.96 }
  };

  // Orbit, Zoom & Touch Camera Controls
  let isDragging = false;
  let prevMouse = { x: 0, y: 0 };
  const raycaster = new THREE.Raycaster();
  const mouseNDC = new THREE.Vector2();

  function updateCameraFromSpherical() {
    const s = window.threeSceneRefs.spherical;
    const t = window.threeSceneRefs.targetLookAt;
    camera.position.x = t.x + s.radius * Math.sin(s.phi) * Math.sin(s.theta);
    camera.position.y = t.y + s.radius * Math.cos(s.phi);
    camera.position.z = t.z + s.radius * Math.sin(s.phi) * Math.cos(s.theta);
    camera.lookAt(t);
  }
  updateCameraFromSpherical();

  canvas.addEventListener('mousedown', (e) => {
    isDragging = true;
    prevMouse = { x: e.clientX, y: e.clientY };
  });

  window.addEventListener('mouseup', () => {
    isDragging = false;
  });

  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    mouseNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouseNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    if (isDragging) {
      const dx = e.clientX - prevMouse.x;
      const dy = e.clientY - prevMouse.y;
      prevMouse = { x: e.clientX, y: e.clientY };
      const s = window.threeSceneRefs.spherical;
      s.theta -= dx * 0.008;
      s.phi = Math.max(0.28, Math.min(1.42, s.phi - dy * 0.008));
      updateCameraFromSpherical();
      return;
    }

    raycaster.setFromCamera(mouseNDC, camera);
    const hits = raycaster.intersectObjects(interactables, false);
    if (hits.length > 0) {
      const data = hits[0].object.userData;
      document.getElementById('insp-tag').textContent = data.tag;
      document.getElementById('insp-title').textContent = data.title;
      document.getElementById('insp-desc').textContent = data.desc;
      canvas.style.cursor = data.actionFn ? 'pointer' : 'grab';
    } else {
      canvas.style.cursor = 'grab';
    }
  });

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    mouseNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouseNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouseNDC, camera);
    const hits = raycaster.intersectObjects(interactables, false);
    if (hits.length > 0 && hits[0].object.userData.actionFn) {
      hits[0].object.userData.actionFn();
    }
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const s = window.threeSceneRefs.spherical;
    s.radius = Math.max(6.5, Math.min(22, s.radius + e.deltaY * 0.008));
    updateCameraFromSpherical();
  }, { passive: false });

  let lastTouch = null;
  let lastPinchDist = null;
  let touchStartPos = null;

  canvas.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
      lastTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      touchStartPos = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      lastPinchDist = null;
    } else if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      lastPinchDist = Math.hypot(dx, dy);
      lastTouch = null;
    }
  }, { passive: true });

  canvas.addEventListener('touchmove', (e) => {
    if (e.touches.length === 1 && lastTouch) {
      const dx = e.touches[0].clientX - lastTouch.x;
      const dy = e.touches[0].clientY - lastTouch.y;
      lastTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      const s = window.threeSceneRefs.spherical;
      s.theta -= dx * 0.008;
      s.phi = Math.max(0.28, Math.min(1.42, s.phi - dy * 0.008));
      updateCameraFromSpherical();
    } else if (e.touches.length === 2 && lastPinchDist !== null) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const delta = lastPinchDist - dist;
      lastPinchDist = dist;
      const s = window.threeSceneRefs.spherical;
      s.radius = Math.max(6.5, Math.min(22, s.radius + delta * 0.035));
      updateCameraFromSpherical();
    }
  }, { passive: true });

  canvas.addEventListener('touchend', (e) => {
    if (e.changedTouches.length === 1 && touchStartPos) {
      const t = e.changedTouches[0];
      const moved = Math.hypot(t.clientX - touchStartPos.x, t.clientY - touchStartPos.y);
      if (moved < 10) {
        const rect = canvas.getBoundingClientRect();
        mouseNDC.x = ((t.clientX - rect.left) / rect.width) * 2 - 1;
        mouseNDC.y = -((t.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(mouseNDC, camera);
        const hits = raycaster.intersectObjects(interactables, false);
        if (hits.length > 0) {
          const data = hits[0].object.userData;
          document.getElementById('insp-tag').textContent = data.tag;
          document.getElementById('insp-title').textContent = data.title;
          document.getElementById('insp-desc').textContent = data.desc;
          if (data.actionFn) data.actionFn();
        }
      }
    }
    lastTouch = null;
    lastPinchDist = null;
  }, { passive: true });

  const resizeObserver = new ResizeObserver(() => {
    if (!container.clientWidth || !container.clientHeight) return;
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
  });
  resizeObserver.observe(container);

  function animate3D() {
    requestAnimationFrame(animate3D);
    renderer.render(scene, camera);
  }
  animate3D();
}

function setCameraPreset(preset) {
  const refs = window.threeSceneRefs;
  if (!refs || !refs.spherical) return;
  if (preset === 'iso') {
    refs.targetLookAt.set(0.4, 1.1, 0);
    refs.spherical = { radius: 13.2, theta: 0.62, phi: 0.96 };
  } else if (preset === 'pcb') {
    refs.targetLookAt.set(-1.4, 0.3, 0.3);
    refs.spherical = { radius: 8.2, theta: 0.15, phi: 0.65 };
  } else if (preset === 'signal') {
    refs.targetLookAt.set(3.8, 2.7, -0.5);
    refs.spherical = { radius: 7.6, theta: 0.78, phi: 1.12 };
  }
  const s = refs.spherical;
  const t = refs.targetLookAt;
  refs.camera.position.x = t.x + s.radius * Math.sin(s.phi) * Math.sin(s.theta);
  refs.camera.position.y = t.y + s.radius * Math.cos(s.phi);
  refs.camera.position.z = t.z + s.radius * Math.sin(s.phi) * Math.cos(s.theta);
  refs.camera.lookAt(t);
}

function update3DHardwareVisuals() {
  const refs = window.threeSceneRefs;
  if (!refs || !refs.redLensMat) return;
  const st = STATES[sim.currentState];

  refs.clkLedMat.emissiveIntensity = sim.clkLevel ? 1.4 : 0.1;
  refs.clkTraceMat.emissiveIntensity = sim.clkLevel ? 1.1 : 0.15;
  refs.rstPlunger.position.y = sim.reset ? 0.35 : 0.44;

  refs.redLensMat.emissiveIntensity = st.r ? 2.1 : 0.04;
  refs.redLensMat.color.setHex(st.r ? 0xef4444 : 0x2a0a0a);

  refs.yelLensMat.emissiveIntensity = st.y ? 2.1 : 0.04;
  refs.yelLensMat.color.setHex(st.y ? 0xfacc15 : 0x2b2108);

  refs.grnLensMat.emissiveIntensity = st.g ? 2.1 : 0.04;
  refs.grnLensMat.color.setHex(st.g ? 0x22c55e : 0x0a2613);

  refs.walkLensMat.emissiveIntensity = st.w ? 2.1 : 0.04;
  refs.walkLensMat.color.setHex(st.w ? 0x38bdf8 : 0x0c1d29);

  refs.traceMaterials.r.emissiveIntensity = st.r ? 1.5 : 0.05;
  refs.traceMaterials.r.color.setHex(st.r ? 0xef4444 : 0x166534);
  refs.traceMaterials.y.emissiveIntensity = st.y ? 1.5 : 0.05;
  refs.traceMaterials.y.color.setHex(st.y ? 0xfacc15 : 0x166534);
  refs.traceMaterials.g.emissiveIntensity = st.g ? 1.5 : 0.05;
  refs.traceMaterials.g.color.setHex(st.g ? 0x22c55e : 0x166534);
  refs.traceMaterials.w.emissiveIntensity = st.w ? 1.5 : 0.05;
  refs.traceMaterials.w.color.setHex(st.w ? 0x38bdf8 : 0x166534);

  refs.signalGlowLight.color.set(st.r && !st.w ? '#ef4444' : st.y ? '#facc15' : st.w ? '#38bdf8' : '#22c55e');
  refs.signalGlowLight.intensity = 1.65;
}

// =========================================================================
// 8. VIEWPORT LAYOUT SWITCHERS, MASTER UI SYNC & BOOTLOADER
// =========================================================================
function setViewMode(mode) {
  sim.viewMode = mode;
  const p3d = document.getElementById('panel-3d');
  const p2d = document.getElementById('panel-2d');

  ['split', '3d', '2d'].forEach(m => {
    const btn = document.getElementById(`btn-view-${m}`);
    btn.className = m === mode
      ? 'hw-btn flex-1 lg:flex-initial justify-center px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 bg-[#304B8E] text-[#F0EFE0] shadow-sm'
      : 'hw-btn flex-1 lg:flex-initial justify-center px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 theme-text-primary';
  });

  if (mode === 'split') {
    p3d.classList.remove('hidden', 'lg:col-span-12');
    p3d.classList.add('lg:col-span-6');
    p2d.classList.remove('hidden', 'lg:col-span-12');
    p2d.classList.add('lg:col-span-6');
  } else if (mode === '3d') {
    p3d.classList.remove('hidden', 'lg:col-span-6');
    p3d.classList.add('lg:col-span-12');
    p2d.classList.add('hidden');
  } else {
    p2d.classList.remove('hidden', 'lg:col-span-6');
    p2d.classList.add('lg:col-span-12');
    p3d.classList.add('hidden');
  }
  drawWaveformCanvas();
}

function set2DSubTab(sub) {
  const schem = document.getElementById('box-2d-schematic');
  const fsmWave = document.getElementById('box-2d-fsm-wave');
  ['both', 'schem', 'fsm'].forEach(id => {
    const b = document.getElementById(`tab-2d-${id}`);
    b.className = id === sub ? 'px-2 py-1 rounded bg-[#83D7EA] text-[#304B8E] font-bold' : 'px-2 py-1 rounded text-[#F0EFE0] hover:bg-[#4688BD]/50';
  });
  schem.classList.toggle('hidden', sub === 'fsm');
  fsmWave.classList.toggle('hidden', sub === 'schem');
  drawWaveformCanvas();
}

function toggleBomModal() {
  const modal = document.getElementById('bom-modal');
  modal.classList.toggle('hidden');
  modal.classList.toggle('flex');
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  document.getElementById('toast-msg').textContent = msg;
  toast.classList.remove('opacity-0');
  setTimeout(() => toast.classList.add('opacity-0'), 2200);
}

function updateAllUI() {
  const st = STATES[sim.currentState];

  document.getElementById('hdr-led-r').className = st.r ? 'w-2 h-2 rounded-full bg-[#EF4444] shadow-[0_0_8px_#EF4444]' : 'w-2 h-2 rounded-full bg-[#5C242B]';
  document.getElementById('hdr-led-y').className = st.y ? 'w-2 h-2 rounded-full bg-[#FACC15] shadow-[0_0_8px_#FACC15]' : 'w-2 h-2 rounded-full bg-[#5E4D1D]';
  document.getElementById('hdr-led-g').className = st.g ? 'w-2 h-2 rounded-full bg-[#22C55E] shadow-[0_0_8px_#22C55E]' : 'w-2 h-2 rounded-full bg-[#1E4D33]';

  document.getElementById('clk-pulse-dot').style.opacity = sim.clkLevel ? '1' : '0.3';
  document.getElementById('val-reset-btn').textContent = sim.reset;
  document.getElementById('val-ped-btn').textContent = sim.pedReq;
  document.getElementById('readout-cycle').textContent = sim.cycleCount;
  document.getElementById('readout-state-bin').textContent = st.code;

  const badge = document.getElementById('readout-state-name');
  badge.textContent = st.name;
  const badgeStyles = {
    GREEN:  'px-1.5 py-0.5 rounded text-[11px] font-bold bg-[#16A34A] text-white border border-[#15803D]',
    YELLOW: 'px-1.5 py-0.5 rounded text-[11px] font-bold bg-[#F59E0B] text-[#1E293B] border border-[#D97706]',
    RED:    'px-1.5 py-0.5 rounded text-[11px] font-bold bg-[#DC2626] text-white border border-[#B91C1C]',
    WALK:   'px-1.5 py-0.5 rounded text-[11px] font-bold bg-[#0284C7] text-white border border-[#0369A1]',
  };
  badge.className = badgeStyles[st.name];

  const setBusBit = (id, bit) => {
    const el = document.getElementById(id);
    el.textContent = bit;
    el.className = bit ? 'font-bold text-[#304B8E] dark:text-[#0B1120] bg-[#83D7EA] px-1 rounded' : 'font-bold text-[#4688BD]/60';
  };
  setBusBit('bus-r', st.r);
  setBusBit('bus-y', st.y);
  setBusBit('bus-g', st.g);
  setBusBit('bus-w', st.w);

  document.getElementById('insp-state').textContent = `${st.name} (${st.code})`;

  update2DSchematicAndFSM();
  drawWaveformCanvas();
  renderVerilogCode();
  renderStateTable();
  update3DHardwareVisuals();
}

window.addEventListener('load', () => {
  loadSavedTheme();
  initThreeJS();
  renderVerilogCode();
  renderStateTable();
  appendSimLog('t=0ns | Simulation initialized -> RESET=0, State=GREEN (2\'b00), R=0 Y=0 G=1');
  updateAllUI();
  startClockTimer();
});

window.addEventListener('resize', () => {
  drawWaveformCanvas();
});