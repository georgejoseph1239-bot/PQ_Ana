/**
 * ADE9000 Power Quality Analyser – Data Simulation Layer
 * Covers all 9 measurement sections; auto-refreshes every 3 s.
 */
const DataSim = (() => {

    // ── Jitter helper ──────────────────────────────────────────
    function j(v, pct = 0.5) {
        return v + v * (pct / 100) * (Math.random() * 2 - 1);
    }
    function jabs(v, abs) { return v + abs * (Math.random() * 2 - 1); }

    // ── Raw-code converters (ADE9000 datasheet factors) ────────
    const CAL_POWER_CC = 3600;    // LSB→W  (calibration constant, adjust per board)
    const CAL_VRMS_CC = 26000;   // LSB→V
    const CAL_IRMS_CC = 52000;   // LSB→A

    // ── Base engineering values ────────────────────────────────
    const base = {
        // Phase voltages (V)
        VA: 230.5, VB: 228.8, VC: 231.2,
        // Phase currents (A)
        IA: 12.40, IB: 11.90, IC: 12.80, IN: 0.42,
        // Power factors
        PFA: 0.960, PFB: 0.942, PFC: 0.971,
        // Frequency (Hz)
        FreqA: 50.010, FreqB: 50.008, FreqC: 50.012,
        // THD (%)
        THDVA: 3.20, THDVB: 3.45, THDVC: 2.98,
        THDIA: 4.10, THDIB: 3.87, THDIC: 4.32,
        // Phase angles (degrees)
        angleVA_IA: -5.2, angleVB_IB: -7.1, angleVC_IC: -4.8,
        angleVA_VB: 120.1, angleVB_VC: 119.9,
        // Temperature (°C)
        temperature: 42.3,
        // Tariff
        tariff: 7.5,
        // Direct registers (hex byte demonstration values)
        CONFIG1: 0x0000, VLEVEL: 0x117514, MASK0: 0xFFFF, MASK1: 0x0000,
    };

    // ── Generate snapshot ──────────────────────────────────────
    function generate() {
        const VA = j(base.VA, 1.1), VB = j(base.VB, 1.1), VC = j(base.VC, 1.1);
        const IA = j(base.IA, 1.8), IB = j(base.IB, 1.8), IC = j(base.IC, 1.8);
        const IN = j(base.IN, 5);
        const PFA = Math.min(1, Math.max(0.6, j(base.PFA, 1.2)));
        const PFB = Math.min(1, Math.max(0.6, j(base.PFB, 1.2)));
        const PFC = Math.min(1, Math.max(0.6, j(base.PFC, 1.2)));
        const FreqA = j(base.FreqA, 0.05);

        // Angles
        const ang_VA_IA = jabs(base.angleVA_IA, 0.3);
        const ang_VB_IB = jabs(base.angleVB_IB, 0.3);
        const ang_VC_IC = jabs(base.angleVC_IC, 0.3);
        const ang_VA_VB = jabs(base.angleVA_VB, 0.15);
        const ang_VB_VC = jabs(base.angleVB_VC, 0.15);

        // Helpers
        const cos = Math.cos, sin = Math.sin, PI = Math.PI;
        const toRad = deg => deg * PI / 180;

        // ── Sec 1: Basic Power (W, VAR, VA)
        const PA = VA * IA * PFA;
        const QA = VA * IA * sin(Math.acos(PFA));
        const SA = VA * IA;

        const PB = VB * IB * PFB;
        const QB = VB * IB * sin(Math.acos(PFB));
        const SB = VB * IB;

        const PC = VC * IC * PFC;
        const QC = VC * IC * sin(Math.acos(PFC));
        const SC = VC * IC;

        const P3 = PA + PB + PC;
        const Q3 = QA + QB + QC;
        const S3 = SA + SB + SC;

        // Raw codes (signed 32-bit – scaled to integer representative)
        const raw = v => Math.round(v * CAL_POWER_CC);
        const rawV = v => Math.round(v * CAL_VRMS_CC);
        const rawI = v => Math.round(v * CAL_IRMS_CC);

        // ── Sec 2: RMS (Full cycle)
        const VArms = j(VA, 0.2), VBrms = j(VB, 0.2), VCrms = j(VC, 0.2);
        const IArms = j(IA, 0.2), IBrms = j(IB, 0.2), ICrms = j(IC, 0.2);
        const INrms = j(IN, 2);

        // ── Sec 3: Fundamental Power & RMS (remove THD distortion)
        const reduce = (v, thd) => v / Math.sqrt(1 + (j(thd, 3) / 100) ** 2);
        const VAfund = reduce(VA, base.THDVA), VBfund = reduce(VB, base.THDVB), VCfund = reduce(VC, base.THDVC);
        const IAfund = reduce(IA, base.THDIA), IBfund = reduce(IB, base.THDIB), ICfund = reduce(IC, base.THDIC);
        const PAfund = VAfund * IAfund * PFA;
        const QAfund = VAfund * IAfund * sin(Math.acos(PFA));
        const SAfund = VAfund * IAfund;

        // ── Sec 4: Half-cycle RMS (slightly lower, single half-wave)
        const VArms_h = j(VA * 0.995, 0.4);
        const IArms_h = j(IA * 0.998, 0.4);

        // ── Sec 5: 10/12-cycle RMS (more averaged = less noise)
        const VArms_t = j(VA * 0.997, 0.1);
        const IArms_t = j(IA * 0.999, 0.1);

        // ── Sec 6: PQ Indices
        const THDVA = Math.max(0, j(base.THDVA, 4));
        const THDVB = Math.max(0, j(base.THDVB, 4));
        const THDVC = Math.max(0, j(base.THDVC, 4));
        const THDIA = Math.max(0, j(base.THDIA, 4));
        const THDIB = Math.max(0, j(base.THDIB, 4));
        const THDIC = Math.max(0, j(base.THDIC, 4));

        // ── Sec 7: Temperature
        const temp = j(base.temperature, 0.8);

        // ── Sec 8: Waveform data (sampled at 4kHz per ADE9000)
        // Return sample metadata only; canvas draws live
        const wfSamples = 256;
        const wfFreq = FreqA;

        // ── Sec 9: Direct register values
        const regs = [
            { name: 'CONFIG1', addr: '0x4800', size: 16, val: base.CONFIG1 },
            { name: 'VLEVEL', addr: '0x4AA', size: 32, val: base.VLEVEL },
            { name: 'MASK0', addr: '0x4820', size: 32, val: base.MASK0 },
            { name: 'MASK1', addr: '0x4821', size: 32, val: base.MASK1 },
            { name: 'PHNOLOAD', addr: '0x4826', size: 32, val: 0x0000 },
            { name: 'ACCMODE', addr: '0x4825', size: 16, val: 0x0100 },
            { name: 'RUN', addr: '0x480', size: 16, val: 0x0001 },
            { name: 'EP_CFG', addr: '0x4489', size: 16, val: 0x0021 },
        ];

        // Voltage unbalance
        const vAvg = (VA + VB + VC) / 3;
        const vUnbal = (Math.max(VA, VB, VC) - vAvg) / vAvg * 100;

        // Events
        const events = [];
        if (VA < 207) events.push({ type: 'Voltage Sag', icon: '⬇', phase: 'VA', val: VA.toFixed(1) + ' V', sev: 'red' });
        if (VA > 253) events.push({ type: 'Voltage Swell', icon: '⬆', phase: 'VA', val: VA.toFixed(1) + ' V', sev: 'red' });
        if (THDVA > 5) events.push({ type: 'High Voltage THD', icon: '〰', phase: 'VA', val: THDVA.toFixed(2) + '%', sev: 'yellow' });
        if (Math.min(PFA, PFB, PFC) < 0.9)
            events.push({ type: 'Low Power Factor', icon: '📉', phase: 'All', val: Math.min(PFA, PFB, PFC).toFixed(3), sev: 'yellow' });

        return {
            ts: new Date(),
            // Sec 1
            sec1: {
                A: { P: PA, Q: QA, S: SA, rawP: raw(PA), rawQ: raw(QA), rawS: raw(SA) },
                B: { P: PB, Q: QB, S: SB, rawP: raw(PB), rawQ: raw(QB), rawS: raw(SB) },
                C: { P: PC, Q: QC, S: SC, rawP: raw(PC), rawQ: raw(QC), rawS: raw(SC) },
                total: { P: P3, Q: Q3, S: S3 },
            },
            // Sec 2
            sec2: {
                V: { A: VArms, B: VBrms, C: VCrms, rawA: rawV(VArms), rawB: rawV(VBrms), rawC: rawV(VCrms) },
                I: { A: IArms, B: IBrms, C: ICrms, N: INrms, rawA: rawI(IArms), rawB: rawI(IBrms), rawC: rawI(ICrms), rawN: rawI(INrms) },
                vAvg, vUnbal,
            },
            // Sec 3
            sec3: {
                VF: { A: VAfund, B: VBfund, C: VCfund },
                IF: { A: IAfund, B: IBfund, C: ICfund },
                PA: { P: PAfund, Q: QAfund, S: SAfund },
            },
            // Sec 4
            sec4: {
                V: { A: VArms_h, B: j(VB * 0.995, 0.4), C: j(VC * 0.995, 0.4) },
                I: { A: IArms_h, B: j(IB * 0.998, 0.4), C: j(IC * 0.998, 0.4), N: j(IN * 0.99, 1) },
            },
            // Sec 5
            sec5: {
                V: { A: VArms_t, B: j(VB * 0.997, 0.1), C: j(VC * 0.997, 0.1) },
                I: { A: IArms_t, B: j(IB * 0.999, 0.1), C: j(IC * 0.999, 0.1), N: j(IN * 0.998, 0.5) },
            },
            // Sec 6
            sec6: {
                THDV: { A: THDVA, B: THDVB, C: THDVC },
                THDI: { A: THDIA, B: THDIB, C: THDIC },
                PF: { A: PFA, B: PFB, C: PFC },
                Freq: { A: FreqA, B: j(base.FreqB, 0.05), C: j(base.FreqC, 0.05) },
                Angle: {
                    VA_IA: ang_VA_IA, VB_IB: ang_VB_IB, VC_IC: ang_VC_IC,
                    VA_VB: ang_VA_VB, VB_VC: ang_VB_VC
                },
            },
            // Sec 7
            sec7: { temp },
            // Sec 8
            sec8: { freq: FreqA, samples: wfSamples },
            // Sec 9
            sec9: { regs },
            // Health score helpers
            V1: VA, pf: PFA, thdV: THDVA, freq: FreqA,
            events,
        };
    }

    // Health score (0-100)
    function healthScore(d) {
        const vDev = Math.abs(d.V1 - 230) / 230 * 100;
        const pfPen = d.pf >= 0.95 ? 0 : (0.95 - d.pf) * 200;
        return Math.max(0, Math.min(100, 100 - vDev * 0.3 - d.thdV * 0.4 - pfPen * 0.3));
    }
    function healthLabel(s) {
        if (s >= 80) return { label: 'GOOD', cls: 'green', clr: '#22c55e', glow: 'rgba(34,197,94,0.5)' };
        if (s >= 60) return { label: 'WARNING', cls: 'yellow', clr: '#facc15', glow: 'rgba(250,204,21,0.5)' };
        return { label: 'DANGER', cls: 'red', clr: '#ef4444', glow: 'rgba(239,68,68,0.5)' };
    }

    let _listeners = [], _interval = null, _latest = generate();
    function start() {
        if (_interval) return;
        _interval = setInterval(() => { _latest = generate(); _listeners.forEach(fn => fn(_latest)); }, 3000);
    }
    function subscribe(fn) { _listeners.push(fn); fn(_latest); }

    return { start, subscribe, healthScore, healthLabel };
})();

DataSim.start();
