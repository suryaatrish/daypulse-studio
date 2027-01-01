from __future__ import annotations

from app.schemas.lesson import (
    ActiveChecks,
    DerivationGapFill,
    DerivationStep,
    FeynmanTeachBackPrompt,
    FirstPrinciplesLessonSchema,
    InteractiveVisualSpec,
    LessonExamples,
    LessonMCQ,
    PrerequisitesChecklist,
    ReadinessQuestion,
    VisualSliderSpec,
)

# Deep, handcrafted first-principles lessons for signature concepts across Surya's tracks,
# plus a domain-aware structured builder for any remaining or newly ingested concept when offline.

CURATED_LESSONS: dict[str, dict] = {
    "anomaly-isolation-forest": {
        "concept_title": "Isolation Forest & Anomaly Path-Length Geometry",
        "tagline": "Why anomalies require exponentially fewer random axis-aligned cuts to isolate than dense normal manifolds.",
        "intuition_first": (
            "Imagine trying to separate one person standing alone in an empty parking lot versus separating one person "
            "packed inside a Mumbai metro coach using straight rope barriers placed at random positions. The person alone "
            "in the parking lot gets fenced off in 1 or 2 random cuts; the person in the crowd needs 10+ cuts. "
            "Isolation Forest turns this simple geometric fact into an unsupervised anomaly detector without ever estimating "
            "expensive high-dimensional probability densities."
        ),
        "plot_family": "isolation_anomaly",
        "sliders": [
            {"key": "contamination", "label": "Anomaly Threshold tau", "min_val": 0.35, "max_val": 0.85, "step": 0.02, "default_val": 0.60},
            {"key": "spread", "label": "Normal Cluster Spread sigma", "min_val": 0.3, "max_val": 1.8, "step": 0.1, "default_val": 0.75},
            {"key": "subsample", "label": "Subsample Size psi", "min_val": 32, "max_val": 512, "step": 32, "default_val": 256},
        ],
        "derivations": [
            {
                "step_number": 1,
                "step_title": "Expected Unsuccessful Search Length in a BST",
                "latex_equation": r"c(\psi) = 2 H(\psi - 1) - \frac{2(\psi - 1)}{\psi}, \quad H(k) \approx \ln(k) + 0.57721566",
                "symbol_definitions": [
                    r"\psi: subsample size per isolation tree (typically 256)",
                    r"H(k): k-th harmonic number (\gamma \approx 0.5772 \text{ Euler-Mascheroni constant})",
                    r"c(\psi): normalizing average path length of random binary search tree",
                ],
                "why_this_step_works": "An isolation tree's external-node termination has the exact same combinatorial topology as an unsuccessful search in a random Binary Search Tree.",
                "geometric_meaning": "Provides a scale-free ruler so path length h(x) can be compared fairly across different subsample sizes psi.",
            },
            {
                "step_number": 2,
                "step_title": "Normalized Exponential Anomaly Score",
                "latex_equation": r"s(x, \psi) = 2^{-\frac{\mathbb{E}[h(x)]}{c(\psi)}} \in (0, 1]",
                "symbol_definitions": [
                    r"h(x): number of random splits from root to external leaf isolating point x",
                    r"\mathbb{E}[h(x)]: empirical mean path length across T trees in the forest",
                    r"s(x, \psi): calibrated anomaly score",
                ],
                "why_this_step_works": "Mapping the ratio E[h(x)] / c(psi) through base-2 decay maps h(x)->0 to s->1 (clear anomaly), h(x)=c(psi) to s=0.5 (indistinguishable normal point), and h(x)>>c(psi) to s->0 (deep interior core).",
                "geometric_meaning": "Exponentially magnifies shallow root-level isolations where genuine outliers live.",
            },
            {
                "step_number": 3,
                "step_title": "Subsampling Anti-Swamping & Anti-Masking Bound",
                "latex_equation": r"\psi \ll N \implies \mathbb{P}(\text{anomaly cluster size in tree} \ge k) = \sum_{j=k}^{\psi} \binom{\psi}{j}\epsilon^j(1-\epsilon)^{\psi-j}",
                "symbol_definitions": [
                    r"N: full dataset size",
                    r"\epsilon: true anomaly contamination fraction (\epsilon \ll 1)",
                ],
                "why_this_step_works": "Small subsamples (psi=256) break up tight micro-clusters of anomalies (masking) and prevent huge normal clouds from overlapping sparse outliers (swamping).",
                "geometric_meaning": "Counter-intuitively, smaller trees isolate anomalies more cleanly than training each tree on all N rows.",
            },
        ],
        "worked_calc": (
            "Suppose psi = 256. Then H(255) ≈ ln(255) + 0.5772 = 5.5413 + 0.5772 = 6.1185. "
            "Thus c(256) = 2(6.1185) - 2(255)/256 = 12.2370 - 1.9922 = 10.2448. "
            "Case A (Fraudulent UPI spike x_anom): isolated at average depth E[h(x_anom)] = 2.4 cuts -> "
            "s = 2^(-2.4 / 10.2448) = 2^(-0.2343) = 0.850 (Flagged > 0.65). "
            "Case B (Normal salary transfer x_norm): E[h(x_norm)] = 11.1 cuts -> "
            "s = 2^(-11.1 / 10.2448) = 2^(-1.0835) = 0.472 (Normal)."
        ),
        "edge_cases": (
            "1. Axis-Aligned Blindness: Because standard iForest cuts parallel to coordinate axes (x_j < v), anomalies lying along a diagonal empty corridor between two correlated features produce artificial artifacts; Extended Isolation Forest (random hyperplane projections) fixes this.\n"
            "2. High Irrelevant Dimension Noise: If 90 of 100 features are pure Gaussian noise, uniform random feature selection wastes cuts on noise axes, flattening s(x) toward 0.5.\n"
            "3. Local vs. Global Density: Sparse normal clusters alongside ultra-dense clusters get false-positive higher scores compared to Local Outlier Factor (LOF)."
        ),
        "scratch_code": (
            "import numpy as np\n"
            "import matplotlib.pyplot as plt\n\n"
            "rng = np.random.default_rng(42)\n"
            "X_norm = rng.normal(loc=0.0, scale=0.7, size=(240, 2))\n"
            "X_anom = np.array([[3.4, 3.1], [-3.2, 2.8], [3.0, -3.5], [0.0, 4.1]])\n"
            "X = np.vstack([X_norm, X_anom])\n\n"
            "def c_factor(n: int) -> float:\n"
            "    if n <= 1:\n"
            "        return 0.0\n"
            "    if n == 2:\n"
            "        return 1.0\n"
            "    return 2.0 * (np.log(n - 1) + 0.5772156649) - 2.0 * (n - 1) / n\n\n"
            "def fit_itree(pts: np.ndarray, depth: int, max_depth: int):\n"
            "    if len(pts) <= 1 or depth >= max_depth:\n"
            "        return ('leaf', len(pts))\n"
            "    feat = int(rng.integers(0, pts.shape[1]))\n"
            "    lo, hi = float(pts[:, feat].min()), float(pts[:, feat].max())\n"
            "    if lo == hi:\n"
            "        return ('leaf', len(pts))\n"
            "    split = float(rng.uniform(lo, hi))\n"
            "    left = pts[pts[:, feat] < split]\n"
            "    right = pts[pts[:, feat] >= split]\n"
            "    return ('node', feat, split, fit_itree(left, depth + 1, max_depth), fit_itree(right, depth + 1, max_depth))\n\n"
            "def path_len(x: np.ndarray, tree, depth: int = 0) -> float:\n"
            "    if tree[0] == 'leaf':\n"
            "        return depth + c_factor(tree[1])\n"
            "    _, feat, split, left, right = tree\n"
            "    return path_len(x, left if x[feat] < split else right, depth + 1)\n\n"
            "psi = 128\n"
            "max_d = int(np.ceil(np.log2(psi)))\n"
            "trees = [fit_itree(X[rng.choice(len(X), size=psi, replace=False)], 0, max_d) for _ in range(60)]\n"
            "avg_h = np.array([np.mean([path_len(x, t) for t in trees]) for x in X])\n"
            "scores = 2.0 ** (-avg_h / c_factor(psi))\n\n"
            "print('Top-4 anomaly scores:', np.round(np.sort(scores)[-4:], 3))\n"
            "print('Median normal score:', round(float(np.median(scores[:-4])), 3))\n"
            "plt.figure(figsize=(6, 4.5))\n"
            "sc = plt.scatter(X[:, 0], X[:, 1], c=scores, cmap='coolwarm', edgecolor='k', s=42)\n"
            "plt.colorbar(sc, label='First-Principles iForest Score s(x)')\n"
            "plt.title('From-Scratch Isolation Forest Anomaly Field')\n"
            "plt.tight_layout()\n"
            "plt.show()\n"
        ),
        "domain_example": (
            "In real-time banking/UPI fraud & battery BMS FDIA anomaly detection (Portfolio Project 1 & SCES 2027 classical baseline), "
            "each transaction vector x = [log_amount, velocity_5m, device_entropy, merchant_risk_z] is scored in O(T log psi) time "
            "(~60 * 8 = 480 comparisons, < 50 microseconds in C/Python) with zero labeled fraud examples required at cold start."
        ),
        "gap_fill": {
            "prompt": "Complete the Isolation Forest anomaly score normalization exponent:",
            "latex_with_blank": r"s(x, \psi) = 2^{-\frac{\mathbb{E}[h(x)]}{\text{[\ \ ?\ \ ]}}}",
            "expected_missing_term": "c(psi)",
            "accepted_aliases": ["c(\\psi)", "c(n)", "c"],
            "hint": "It is the expected external path length of an unsuccessful search in a random BST of size psi.",
            "explanation": "Dividing E[h(x)] by c(psi) makes the score invariant to subsample size psi so s ≈ 0.5 for typical normal points.",
        },
        "mcqs": [
            {
                "question": "If every point in a test batch receives an Isolation Forest score s(x, psi) ≈ 0.50, what does that indicate geometrically?",
                "options": [
                    "Half of the dataset consists of severe anomalies.",
                    "The sample has no distinct easily isolated outliers; path lengths match average random BST depth c(psi).",
                    "The tree height limit max_depth was set to zero.",
                    "The contamination threshold was set above 1.0.",
                ],
                "correct_index": 1,
                "explanation": "When E[h(x)] ≈ c(psi), the exponent is -1 and s(x) = 2^(-1) = 0.50, indicating uniform/indistinguishable normal structure.",
            },
            {
                "question": "Why does Isolation Forest typically cap subsample size at psi = 256 even when N = 1,000,000 rows?",
                "options": [
                    "Because harmonic numbers H(n) diverge above n = 256.",
                    "To prevent swamping and masking while keeping tree depth ceil(log2(256)) = 8 fast and clean.",
                    "Because Python lists cannot recurse deeper than 8 levels.",
                    "Because larger psi forces s(x) to become negative.",
                ],
                "correct_index": 1,
                "explanation": "Small subsamples isolate sparse outliers cleanly before dense normal clouds or duplicate anomaly clusters mask them.",
            },
            {
                "question": "Which geometric failure mode affects axis-aligned Isolation Trees on strongly correlated features y ≈ x?",
                "options": [
                    "Axis-aligned rectangular splits create ghost low-score bands parallel to the x and y axes away from the diagonal.",
                    "The score exceeds 2.0 on correlated features.",
                    "Trees become cyclic graphs instead of DAGs.",
                    "Harmonic normalization divides by zero whenever correlation > 0.8.",
                ],
                "correct_index": 0,
                "explanation": "Axis-parallel cuts intersect the x and y projections of the diagonal cloud, creating artificial cross-shaped low-anomaly artifacts.",
            },
        ],
        "feynman_points": [
            "Explain intuitively why sparse outliers terminate near the root while dense normal points need many splits.",
            "State the role of c(psi) and interpret s -> 1, s ≈ 0.5, and s -> 0.",
            "Mention why small subsampling (psi = 256) mitigates masking and swamping AND mention the axis-aligned correlation limitation.",
        ],
    },
    "qml-qubits-bloch-gates": {
        "concept_title": "Qubits, Hilbert Space Geometry, Bloch Sphere & Single-Qubit Unitary Gates",
        "tagline": "Rebuilding single-qubit quantum states from C^2 inner products, global-phase quotients, and SU(2) rotations.",
        "intuition_first": (
            "A classical coin on a table is either Heads (0) or Tails (1), and a probabilistic coin is just a weighted bet p on Heads "
            "and (1-p) on Tails along a straight line segment. A qubit lives on the surface of a 3D globe (the Bloch sphere): "
            "latitude theta controls the measurement probabilities of 0 vs 1, while longitude phi stores relative wave phase that can "
            "constructively or destructively interfere when rotated before measurement."
        ),
        "plot_family": "bloch_sphere_qubit",
        "sliders": [
            {"key": "theta", "label": "Polar Angle theta (rad)", "min_val": 0.0, "max_val": 3.1416, "step": 0.05, "default_val": 1.05},
            {"key": "phi", "label": "Azimuthal Phase phi (rad)", "min_val": 0.0, "max_val": 6.2832, "step": 0.08, "default_val": 0.78},
            {"key": "ry_angle", "label": "Gate Rotation Ry(alpha)", "min_val": -3.1416, "max_val": 3.1416, "step": 0.08, "default_val": 0.52},
        ],
        "derivations": [
            {
                "step_number": 1,
                "step_title": "Normalized Pure State & Global Phase Invariance in C^2",
                "latex_equation": r"|\psi\rangle = \alpha|0\rangle + \beta|1\rangle \in \mathbb{C}^2, \quad |\alpha|^2 + |\beta|^2 = 1, \quad e^{i\gamma}|\psi\rangle \sim |\psi\rangle",
                "symbol_definitions": [
                    r"\alpha, \beta \in \mathbb{C}: probability amplitudes",
                    r"|0\rangle = [1, 0]^T, |1\rangle = [0, 1]^T: computational Z-eigenbasis",
                    r"\gamma \in \mathbb{R}: unobservable global phase",
                ],
                "why_this_step_works": "For any observable M, <psi|e^{-i gamma} M e^{i gamma}|psi> = <psi|M|psi>, removing 1 real degree of freedom alongside normalization (4 - 2 = 2 real angles).",
                "geometric_meaning": "Reduces the unit 3-sphere in C^2 via the Hopf fibration to the 2-sphere S^2 (Bloch sphere).",
            },
            {
                "step_number": 2,
                "step_title": "Bloch Sphere Parameterization & Density Matrix Form",
                "latex_equation": r"|\psi(\theta,\phi)\rangle = \cos\frac{\theta}{2}|0\rangle + e^{i\phi}\sin\frac{\theta}{2}|1\rangle, \quad \rho = |\psi\rangle\langle\psi| = \frac{I + \mathbf{r}\cdot\boldsymbol{\sigma}}{2}",
                "symbol_definitions": [
                    r"\theta \in [0, \pi]: polar angle from +Z north pole |0\rangle",
                    r"\phi \in [0, 2\pi): relative azimuthal phase in XY plane",
                    r"\mathbf{r} = (\sin\theta\cos\phi, \sin\theta\sin\phi, \cos\theta): Bloch vector (\|\mathbf{r}\|_2 = 1 \text{ pure}, <1 \text{ mixed})",
                ],
                "why_this_step_works": "Orthogonal states |0> (theta=0) and |1> (theta=pi) are antipodal (180 deg apart on Bloch sphere, 90 deg in Hilbert space), explaining the half-angle theta/2.",
                "geometric_meaning": "Expectation values (<X>, <Y>, <Z>) are literally the Cartesian coordinates (r_x, r_y, r_z) of the qubit on the unit sphere.",
            },
            {
                "step_number": 3,
                "step_title": "Matrix Exponential of Pauli Generators (SU(2) Rotation Gates)",
                "latex_equation": r"R_{\hat{n}}(\alpha) = \exp\!\left(-i\frac{\alpha}{2}\hat{n}\cdot\boldsymbol{\sigma}\right) = \cos\frac{\alpha}{2}\,I - i\sin\frac{\alpha}{2}(\hat{n}\cdot\boldsymbol{\sigma})",
                "symbol_definitions": [
                    r"\hat{n} = (n_x, n_y, n_z): unit rotation axis in \mathbb{R}^3",
                    r"\boldsymbol{\sigma} = (X, Y, Z): Pauli matrices with (\hat{n}\cdot\boldsymbol{\sigma})^2 = I",
                ],
                "why_this_step_works": "Because (n . sigma)^2 = I, even Taylor powers collapse to cos(alpha/2) I and odd Taylor powers collapse to -i sin(alpha/2)(n . sigma).",
                "geometric_meaning": "Every parameterized VQC / QRC single-qubit gate Rx, Ry, Rz rigidly rotates the Bloch vector r by angle alpha around axis n.",
            },
        ],
        "worked_calc": (
            "Start in |0> -> Bloch vector r_0 = (0, 0, 1). Apply Ry(pi/3): "
            "cos(pi/6) = sqrt(3)/2 ≈ 0.8660, sin(pi/6) = 0.5 -> |psi> = 0.8660|0> + 0.5|1>. "
            "Now apply Rz(pi/2): up to global phase e^{-i pi/4}, |psi'> = 0.8660|0> + 0.5 i |1> (theta = pi/3, phi = pi/2). "
            "Observable expectations: <Z> = cos(pi/3) = 0.50, <X> = sin(pi/3)cos(pi/2) = 0.0, <Y> = sin(pi/3)sin(pi/2) = +0.8660. "
            "Check purity: r_x^2 + r_y^2 + r_z^2 = 0 + 0.75 + 0.25 = 1.0."
        ),
        "edge_cases": (
            "1. Z-Measurement Phase Blindness: Measuring |+> = (|0>+|1>)/sqrt(2) and |-> = (|0>-|1>)/sqrt(2) directly in the Z basis yields identical 50/50 probabilities! You MUST apply H (or Ry(-pi/2)) first to convert relative phase into Z-population difference.\n"
            "2. Mixed States Inside the Ball: After tracing out an entangled bath or ancilla reset (as in your SCES 2027 QRC), ||r||_2 < 1; no unitary gate can restore purity without fresh reset/ancilla.\n"
            "3. Parameter-Shift Factor of 1/2: Because the generator is -i(alpha/2)P with eigenvalues ±1/2, the exact analytic gradient of <M>(alpha) is [<M>(alpha + pi/2) - <M>(alpha - pi/2)] / 2."
        ),
        "scratch_code": (
            "import numpy as np\n"
            "import matplotlib.pyplot as plt\n\n"
            "I2 = np.eye(2, dtype=complex)\n"
            "X = np.array([[0, 1], [1, 0]], dtype=complex)\n"
            "Y = np.array([[0, -1j], [1j, 0]], dtype=complex)\n"
            "Z = np.array([[1, 0], [0, -1]], dtype=complex)\n\n"
            "def rot(pauli: np.ndarray, angle: float) -> np.ndarray:\n"
            "    return np.cos(angle / 2.0) * I2 - 1j * np.sin(angle / 2.0) * pauli\n\n"
            "ket0 = np.array([1.0 + 0j, 0.0 + 0j])\n"
            "angles = np.linspace(0, 2 * np.pi, 120)\n"
            "exp_x, exp_y, exp_z = [], [], []\n"
            "for a in angles:\n"
            "    psi = rot(Z, 0.7 * a) @ (rot(Y, a) @ ket0)\n"
            "    rho = np.outer(psi, psi.conj())\n"
            "    exp_x.append(float(np.real(np.trace(rho @ X))))\n"
            "    exp_y.append(float(np.real(np.trace(rho @ Y))))\n"
            "    exp_z.append(float(np.real(np.trace(rho @ Z))))\n\n"
            "norms = np.array(exp_x)**2 + np.array(exp_y)**2 + np.array(exp_z)**2\n"
            "print('Max purity deviation from 1.0:', float(np.max(np.abs(norms - 1.0))))\n"
            "plt.figure(figsize=(6.5, 4))\n"
            "plt.plot(angles, exp_x, label='<X>')\n"
            "plt.plot(angles, exp_y, label='<Y>')\n"
            "plt.plot(angles, exp_z, label='<Z>')\n"
            "plt.xlabel('Encoding Angle alpha (rad)')\n"
            "plt.ylabel('Pauli Expectation')\n"
            "plt.title('Single-Qubit Feature Encoding Trajectory (<X>, <Y>, <Z>)')\n"
            "plt.legend()\n"
            "plt.grid(alpha=0.3)\n"
            "plt.tight_layout()\n"
            "plt.show()\n"
        ),
        "domain_example": (
            "Directly underpins your MTech Thesis & SCES 2027 Viva Defense: when encoding normalized discharge/sensor deltas u_t into "
            "each qubit via Ry(alpha u_t) Rz(beta u_t), reading out all 3 Pauli coordinates (<X_i>, <Y_i>, <Z_i>) extracts both amplitude "
            "and phase harmonics instead of throwing away azimuthal phase information."
        ),
        "gap_fill": {
            "prompt": "Fill in the trigonometric half-angle generator identity for a Pauli rotation gate R_P(theta) = exp(-i theta P / 2):",
            "latex_with_blank": r"R_P(\theta) = \cos\!\left(\frac{\theta}{2}\right)I - i\,\text{[\ \ ?\ \ ]}\,P",
            "expected_missing_term": "sin(theta/2)",
            "accepted_aliases": ["\\sin(\\theta/2)", "\\sin\\frac{\\theta}{2}", "sin(\\theta/2)"],
            "hint": "Recall P^2 = I splits the matrix exponential Taylor series into cos(theta/2) and sin(theta/2).",
            "explanation": "Because P^2 = I for any Pauli matrix P in {X, Y, Z}, odd terms sum to -i sin(theta/2) P.",
        },
        "mcqs": [
            {
                "question": "Why does the Bloch sphere parameterization use cos(theta/2) and sin(theta/2) rather than cos(theta) and sin(theta)?",
                "options": [
                    "Because orthogonal Hilbert-space kets |0> and |1> map to antipodal points (theta = 0 and theta = pi) on the Bloch sphere.",
                    "Because complex numbers only span pi radians.",
                    "To make probabilities sum to 2 instead of 1.",
                    "Because Pauli Z has eigenvalues +2 and -2.",
                ],
                "correct_index": 0,
                "explanation": "At theta = pi, cos(pi/2) = 0 and sin(pi/2) = 1 gives |1>; using cos(theta) would make theta = pi equal -|0> (same physical state as |0>!).",
            },
            {
                "question": "If a single-qubit reduced density matrix rho after partial trace has Bloch vector r = (0, 0, 0), what is Tr(rho^2)?",
                "options": ["1.0 (pure state)", "0.5 (maximally mixed state I/2)", "0.0", "2.0"],
                "correct_index": 1,
                "explanation": "For rho = (I + r . sigma)/2, Tr(rho^2) = (1 + ||r||^2)/2 = 1/2 when ||r|| = 0.",
            },
            {
                "question": "Two states |psi_1> = (|0> + |1>)/sqrt(2) and |psi_2> = (|0> + i|1>)/sqrt(2) are measured only in the computational Z basis. What are P(0) for each?",
                "options": [
                    "P(0) = 1.0 and P(0) = 0.0",
                    "Both yield P(0) = 0.5; a basis rotation (X or Y measurement) is required to distinguish their relative phase.",
                    "P(0) = 0.5 and P(0) = 0.25",
                    "P(0) is imaginary for |psi_2>",
                ],
                "correct_index": 1,
                "explanation": "|1/sqrt(2)|^2 = 0.5 and |i/sqrt(2)|^2 = 0.5; Z measurement alone discards the azimuthal phase phi.",
            },
        ],
        "feynman_points": [
            "Derive why a normalized state in C^2 has 2 physical real degrees of freedom (theta, phi) after removing norm and global phase.",
            "Show how Pauli expectations (<X>, <Y>, <Z>) map to the 3D Bloch vector r and differentiate pure (||r||=1) vs mixed (||r||<1) states.",
            "Derive R_P(theta) = cos(theta/2)I - i sin(theta/2)P from P^2 = I.",
        ],
    },
    "qml-qrc-ancilla-reset": {
        "concept_title": "Quantum Reservoir Computing (QRC) & Partial Ancilla-Reset Fading Memory",
        "tagline": "Why fixed unitary dynamics + periodic partial trace/reset yields an exponentially rich fading-memory temporal kernel without barren plateaus.",
        "intuition_first": (
            "Drop pebbles one after another into a small glass tank of water and photograph the surface ripples to deduce the size and timing "
            "of recent pebbles. If the tank walls are perfectly frictionless mirrors (pure unitary circuit), ripples from 1,000 steps ago bounce "
            "forever and drown today's pebble in chaos. If you drain the entire tank every step (full reset), you lose all memory of yesterday. "
            "Resetting 1 ancilla qubit while keeping 4 bath/memory qubits acts as controlled damping: old inputs fade geometrically while "
            "nonlinear multi-qubit interactions mix recent history, and only a fast convex linear Ridge readout is trained!"
        ),
        "plot_family": "fourier_wave_packet",
        "sliders": [
            {"key": "gamma", "label": "Reset Coupling / Decay gamma", "min_val": 0.05, "max_val": 0.95, "step": 0.05, "default_val": 0.35},
            {"key": "coupling", "label": "Ising Coupling J", "min_val": 0.1, "max_val": 2.5, "step": 0.1, "default_val": 0.9},
            {"key": "ridge", "label": "Readout Ridge log10(lambda)", "min_val": -4.0, "max_val": 1.0, "step": 0.25, "default_val": -2.0},
        ],
        "derivations": [
            {
                "step_number": 1,
                "step_title": "CPTP Ancilla-Reset Quantum Channel Update",
                "latex_equation": r"\rho_t^{(B)} = \mathrm{Tr}_A\!\left[\,U(u_t)\,\Big(|0\rangle\langle 0|_A \otimes \rho_{t-1}^{(B)}\Big)\,U(u_t)^\dagger\,\right]",
                "symbol_definitions": [
                    r"A: 1 reset ancilla/injection qubit; B: n_B persistent bath/memory qubits",
                    r"\rho_{t-1}^{(B)} \in \mathbb{C}^{2^{n_B}\times 2^{n_B}}: bath reduced density matrix at step t-1",
                    r"U(u_t) = U_{\mathrm{ent}}\,U_{\mathrm{enc}}(u_t): input-conditioned reservoir unitary",
                ],
                "why_this_step_works": "Tensoring fresh |0><0|_A and taking partial trace Tr_A defines a strict Completely Positive Trace-Preserving (CPTP) Kraus map Phi_{u_t} on the bath.",
                "geometric_meaning": "Contracts the bath Hilbert-Schmidt distance at rate (1 - gamma) per step, guaranteeing the Echo State / Fading Memory Property.",
            },
            {
                "step_number": 2,
                "step_title": "Hilbert-Schmidt Contraction & Echo State Property (ESP)",
                "latex_equation": r"\|\rho_t^{(B)} - \sigma_t^{(B)}\|_1 \le \eta\,\|\rho_{t-1}^{(B)} - \sigma_{t-1}^{(B)}\|_1 \le \eta^t \|\rho_0^{(B)} - \sigma_0^{(B)}\|_1, \quad \eta < 1",
                "symbol_definitions": [
                    r"\|\cdot\|_1: trace norm",
                    r"\eta \in (0, 1): Dobrushin contraction coefficient controlled by ancilla-bath swap/entangling angle",
                ],
                "why_this_step_works": "Strict CPTP contractivity (eta < 1) washes out arbitrary initial states rho_0 vs sigma_0 exponentially fast, making observables z_t a unique causal functional of {u_t, u_{t-1}, ...}.",
                "geometric_meaning": "Prevents pure-unitary quasi-periodic revivals while tuning memory horizon tau_mem ≈ 1 / (1 - eta).",
            },
            {
                "step_number": 3,
                "step_title": "Barren-Plateau-Free Convex Ridge Readout",
                "latex_equation": r"W^* = \arg\min_W \|Z W - Y\|_F^2 + \lambda \|W\|_F^2 = (Z^T Z + \lambda I)^{-1} Z^T Y",
                "symbol_definitions": [
                    r"Z \in \mathbb{R}^{T \times M}: measured Pauli expectation features (e.g., 1-body & 2-body Paulis + lag summaries)",
                    r"\lambda > 0: Tikhonov / Ridge regularization stabilizing finite-shot NISQ sampling noise",
                ],
                "why_this_step_works": "Zero quantum circuit parameters are differentiated via backprop or parameter-shift; optimization is strictly convex in R^M with a unique closed-form global minimum.",
                "geometric_meaning": "Eliminates Var[dL/dtheta] ~ O(2^{-n}) barren plateaus completely while keeping NISQ shot cost O(T * M * N_shots) linear in sequence length.",
            },
        ],
        "worked_calc": (
            "For a 5-qubit sequential ancilla-reset reservoir (1 ancilla A + 4 bath qubits B, Hilbert dimension d = 32, density matrix 32x32): "
            "Measuring 1-body <X_i, Y_i, Z_i> across 5 qubits (15 features) + 3 nearest-neighbor <Z_i Z_{i+1}> correlators = 18 Pauli features per step. "
            "With 6 summary lag/EMA statistics + intercept -> p = 114 linear parameters. Solving (Z^T Z + lambda I)^{-1} Z^T y costs O(T p^2 + p^3) ≈ 1.5x10^6 FLOPs (< 2 ms on CPU!)."
        ),
        "edge_cases": (
            "1. Zero Entanglement Limit: If ancilla-bath CNOT/Ising coupling J = 0, Tr_A discards the input completely and bath memory is frozen.\n"
            "2. Finite-Shot Readout Noise (10^3–10^4 shots): Sampling variance sigma^2 / N_shots acts as additive feature noise in Z, biasing small singular directions unless lambda scales with 1/N_shots.\n"
            "3. Classical Volterra Parity Check: At low nonlinearity or small qubit counts, a degree-2/3 polynomial Echo State Network or Ridge control can match QRC — honest benchmarking must always include solver-matched classical controls."
        ),
        "scratch_code": (
            "import numpy as np\n"
            "import matplotlib.pyplot as plt\n\n"
            "# Minimal 2-qubit (1 Ancilla + 1 Bath) CPTP density-matrix QRC from scratch\n"
            "I2 = np.eye(2, dtype=complex)\n"
            "X = np.array([[0, 1], [1, 0]], dtype=complex)\n"
            "Y = np.array([[0, -1j], [1j, 0]], dtype=complex)\n"
            "Z = np.array([[1, 0], [0, -1]], dtype=complex)\n\n"
            "def ry(a): return np.cos(a/2)*I2 - 1j*np.sin(a/2)*Y\n"
            "def rz(a): return np.cos(a/2)*I2 - 1j*np.sin(a/2)*Z\n\n"
            "# Partial swap / Ising interaction U_ent = exp(-i J (X x X + Z x Z) / 2)\n"
            "J = 0.85\n"
            "H_int = np.kron(X, X) + 0.7 * np.kron(Z, Z)\n"
            "eigvals, eigvecs = np.linalg.eigh(H_int)\n"
            "U_ent = eigvecs @ np.diag(np.exp(-1j * J * eigvals)) @ eigvecs.conj().T\n\n"
            "T = 90\n"
            "t = np.arange(T)\n"
            "u = 0.6 * np.sin(0.22 * t) + 0.3 * np.cos(0.09 * t)\n"
            "u[55:60] += 1.6  # Injected transient anomaly burst!\n\n"
            "rho_B = np.array([[1, 0], [0, 0]], dtype=complex)\n"
            "ket00_A = np.array([[1, 0], [0, 0]], dtype=complex)\n"
            "feats = []\n"
            "for ut in u:\n"
            "    rho_AB = np.kron(ket00_A, rho_B)\n"
            "    U_enc = np.kron(rz(1.1*ut) @ ry(1.4*ut), ry(0.4*ut))\n"
            "    U = U_ent @ U_enc\n"
            "    rho_post = U @ rho_AB @ U.conj().T\n"
            "    obs = [\n"
            "        np.real(np.trace(rho_post @ np.kron(Z, I2))),\n"
            "        np.real(np.trace(rho_post @ np.kron(I2, Z))),\n"
            "        np.real(np.trace(rho_post @ np.kron(I2, X))),\n"
            "        np.real(np.trace(rho_post @ np.kron(Z, Z))),\n"
            "    ]\n"
            "    feats.append(obs)\n"
            "    # Partial trace over Ancilla A (indices 0,1 vs 2,3)\n"
            "    rho_4 = rho_post.reshape(2, 2, 2, 2)\n"
            "    rho_B = np.trace(rho_4, axis1=0, axis2=2)\n\n"
            "F = np.array(feats)\n"
            "mu, cov = F[:45].mean(axis=0), np.cov(F[:45].T) + 1e-3*np.eye(4)\n"
            "diff = F - mu\n"
            "anom_score = np.sum((diff @ np.linalg.inv(cov)) * diff, axis=1)\n"
            "print('Normal max score:', round(float(anom_score[10:50].max()), 2))\n"
            "print('Burst peak score:', round(float(anom_score[55:62].max()), 2))\n"
            "plt.figure(figsize=(6.5, 4))\n"
            "plt.plot(t, anom_score, color='#ef4444', lw=1.8, label='QRC Mahalanobis Residual')\n"
            "plt.axvspan(55, 60, color='orange', alpha=0.25, label='Injected Anomaly Window')\n"
            "plt.title('1A+1B Ancilla-Reset QRC Temporal Anomaly Detection')\n"
            "plt.xlabel('Time Step t')\n"
            "plt.legend()\n"
            "plt.tight_layout()\n"
            "plt.show()\n"
        ),
        "domain_example": (
            "Core mathematical defense of your SCES 2027 paper & MTech Thesis: 1A+4B ancilla-reset QRC processes sequential degradation "
            "deltas with fading memory controlled by ancilla-bath coupling, trained via closed-form Ridge + Online Conformal/CUSUM without "
            "suffering VQC gradient vanishing."
        ),
        "gap_fill": {
            "prompt": "Complete the closed-form Ridge regression readout equation for reservoir matrix Z and targets Y:",
            "latex_with_blank": r"W^* = (\,Z^T Z + \text{[\ \ ?\ \ ]}\,)^{-1} Z^T Y",
            "expected_missing_term": "lambda I",
            "accepted_aliases": ["\\lambda I", "lambda*I", "\\lambda \\mathbf{I}"],
            "hint": "Tikhonov diagonal regularization scaled by hyperparameter lambda.",
            "explanation": "Adding lambda I makes Z^T Z + lambda I strictly positive definite even under collinear Pauli features or NISQ shot noise.",
        },
        "mcqs": [
            {
                "question": "Why does a purely unitary multi-step quantum circuit WITHOUT partial reset or measurement struggle as a fading-memory reservoir?",
                "options": [
                    "Unitary matrices have determinant zero.",
                    "Unitary evolution preserves trace distance ||U(rho - sigma)U^dagger||_1 = ||rho - sigma||_1, so initial conditions never fade.",
                    "Unitary matrices cannot act on more than 2 qubits.",
                    "Pauli expectations exceed 1.0 under unitary evolution.",
                ],
                "correct_index": 1,
                "explanation": "Exact unitarity is distance-preserving (eta = 1), violating the strict contraction eta < 1 required by the Echo State Property.",
            },
            {
                "question": "How does QRC avoid the McClean et al. Barren Plateau phenomenon that plagues deep VQCs?",
                "options": [
                    "By training only a classical convex linear/Ridge readout on measured observables while keeping the quantum reservoir dynamics fixed.",
                    "By setting Planck's constant to 1.",
                    "By avoiding all entangling gates.",
                    "By using 10,000 layers of random CNOTs and differentiating every gate.",
                ],
                "correct_index": 0,
                "explanation": "No gradient descent is performed through deep parameterized quantum circuits; only the linear readout W is optimized.",
            },
            {
                "question": "When benchmarking QRC for anomaly detection in a rigorous thesis/paper defense, which baseline control is essential?",
                "options": [
                    "A random coin flip classifier only.",
                    "Solver-matched classical controls (e.g., Ridge/Poly-Ridge, Echo State Network, RBF-SVM, Z-score) on identical disjoint splits.",
                    "Evaluating on the training split to maximize F1.",
                    "Point-adjusted F1 where predicting 1 point marks a 500-step window right.",
                ],
                "correct_index": 1,
                "explanation": "Matched classical controls isolate whether quantum reservoir features genuinely add value over classical nonlinear lags.",
            },
        ],
        "feynman_points": [
            "Write the CPTP ancilla-reset update rho_t^(B) = Tr_A[U(u_t)(|0><0|_A x rho_{t-1}^(B))U(u_t)^dagger] and explain why partial reset induces fading memory.",
            "Contrast full reset (zero temporal memory) vs pure unitary (zero forgetting) vs partial ancilla reset (tunable fading horizon).",
            "Explain why closed-form Ridge readout avoids barren plateaus and how shot noise scales regularization lambda.",
        ],
    },
}


def build_default_lesson_for_concept(
    slug: str,
    title: str,
    track_title: str,
    prereq_titles: list[str],
) -> FirstPrinciplesLessonSchema:
    """Return a strictly validated FirstPrinciplesLessonSchema for any concept node."""
    if slug in CURATED_LESSONS:
        c = CURATED_LESSONS[slug]
        return FirstPrinciplesLessonSchema(
            concept_title=c["concept_title"],
            tagline=c["tagline"],
            intuition_first=c["intuition_first"],
            prerequisites_checklist=PrerequisitesChecklist(
                prerequisite_concepts=prereq_titles or ["High-school algebra & logical reasoning"],
                readiness_questions=[
                    ReadinessQuestion(
                        question=f"Can you state in one plain sentence what problem '{prereq_titles[0] if prereq_titles else 'core mathematical notation'}' solves?",
                        quick_answer="It establishes the foundational representation and invariants used in Step 1 of the derivation below.",
                    ),
                    ReadinessQuestion(
                        question="Why do we derive invariants before calling high-level library functions?",
                        quick_answer="Because interview follow-ups and edge-case failures happen precisely when library assumptions break.",
                    ),
                    ReadinessQuestion(
                        question="How will you verify your understanding after reading the derivation?",
                        quick_answer="By working a small hand calculation, running the NumPy scratch code, and completing the Feynman teach-back unassisted.",
                    ),
                ],
            ),
            math_derivation=[DerivationStep(**d) for d in c["derivations"]],
            examples=LessonExamples(
                real_world_analogy=c["intuition_first"],
                worked_numerical_hand_calc=c["worked_calc"],
                edge_cases_and_counterexamples=c["edge_cases"],
                scratch_python_numpy_code=c["scratch_code"],
                domain_linked_example=c["domain_example"],
                interactive_visual_spec=InteractiveVisualSpec(
                    title=f"Interactive First-Principles Lab — {c['concept_title']}",
                    caption="Drag the live parameter sliders below to inspect geometric sensitivity, or execute the Matplotlib lab script.",
                    plot_family=c["plot_family"],
                    sliders=[VisualSliderSpec(**s) for s in c["sliders"]],
                    matplotlib_script=c["scratch_code"],
                ),
            ),
            active_checks=ActiveChecks(
                mcqs=[LessonMCQ(**m) for m in c["mcqs"]],
                derivation_gap_fill=DerivationGapFill(**c["gap_fill"]),
                feynman_prompt=FeynmanTeachBackPrompt(
                    scenario_prompt=(
                        f"Close your notes and explain '{c['concept_title']}' aloud/in writing to a skeptical technical interviewer "
                        "from absolute first principles—starting from physical/geometric intuition, writing the key equation, and naming one failure mode."
                    ),
                    must_cover_points=c["feynman_points"],
                ),
            ),
        )

    # Choose domain-appropriate visual family & concrete scratch code based on track/slug keywords
    lower = f"{slug} {title} {track_title}".lower()
    if any(k in lower for k in ("quantum", "qml", "qubit", "hilbert", "vqc", "qsvm", "qnn", "qrc")):
        plot_family = "bloch_sphere_qubit"
        sliders = [
            VisualSliderSpec(key="theta", label="State Angle theta (rad)", min_val=0.0, max_val=3.1416, step=0.05, default_val=1.1),
            VisualSliderSpec(key="phi", label="Relative Phase phi (rad)", min_val=0.0, max_val=6.2832, step=0.08, default_val=0.9),
            VisualSliderSpec(key="ry_angle", label="Circuit Parameter alpha", min_val=-3.14, max_val=3.14, step=0.08, default_val=0.6),
        ]
        eq1 = r"\langle \psi(\boldsymbol{\theta}) | \hat{O} | \psi(\boldsymbol{\theta}) \rangle = \mathrm{Tr}\!\left(\rho(\boldsymbol{\theta})\,\hat{O}\right)"
        eq2 = r"\frac{\partial \langle \hat{O} \rangle}{\partial \theta_k} = \frac{1}{2}\Big[\langle \hat{O} \rangle_{\theta_k + \frac{\pi}{2}} - \langle \hat{O} \rangle_{\theta_k - \frac{\pi}{2}}\Big]"
        eq3 = r"K_Q(x, x') = |\langle \phi(x) | \phi(x') \rangle|^2 = \mathrm{Tr}\!\left(\rho(x)\,\rho(x')\right)"
        gap_term = "pi/2"
        gap_latex = r"\frac{\partial f(\theta)}{\partial \theta} = \frac{f(\theta + \text{[\ \ ?\ \ ]}) - f(\theta - \text{[\ \ ?\ \ ]})}{2}"
        scratch = (
            f"# First-Principles NumPy Lab: {title}\n"
            "import numpy as np\n"
            "import matplotlib.pyplot as plt\n\n"
            "def encode_state(x: float, theta: float) -> np.ndarray:\n"
            "    ang = x * theta\n"
            "    return np.array([np.cos(ang / 2), np.exp(1j * 0.5 * x) * np.sin(ang / 2)], dtype=complex)\n\n"
            "xs = np.linspace(-np.pi, np.pi, 100)\n"
            "ref = encode_state(0.0, 1.4)\n"
            "kernel_vals = [float(np.abs(np.vdot(ref, encode_state(x, 1.4))) ** 2) for x in xs]\n"
            "print('Kernel at x=0:', round(kernel_vals[50], 4), 'Min kernel:', round(min(kernel_vals), 4))\n"
            "plt.figure(figsize=(6, 3.8))\n"
            "plt.plot(xs, kernel_vals, lw=2, color='#6366f1')\n"
            f"plt.title('Quantum Fidelity Kernel Profile — {title}')\n"
            "plt.xlabel('Feature Displacement dx')\n"
            "plt.ylabel('Fidelity |<phi(0)|phi(dx)>|^2')\n"
            "plt.grid(alpha=0.3)\n"
            "plt.tight_layout()\n"
            "plt.show()\n"
        )
    elif any(k in lower for k in ("stat", "prob", "hypoth", "p-value", "quant", "risk", "time-series")):
        plot_family = "hypothesis_pvalue"
        sliders = [
            VisualSliderSpec(key="effect_z", label="Observed Test Statistic z", min_val=0.0, max_val=4.0, step=0.1, default_val=2.15),
            VisualSliderSpec(key="alpha", label="Significance Level alpha", min_val=0.01, max_val=0.15, step=0.01, default_val=0.05),
            VisualSliderSpec(key="sample_n", label="Sample Size n", min_val=10, max_val=300, step=10, default_val=64),
        ]
        eq1 = r"Z = \frac{\bar{X}_n - \mu_0}{\sigma / \sqrt{n}} \xrightarrow{d} \mathcal{N}(0, 1) \quad \text{under } H_0"
        eq2 = r"p\text{-value} = \mathbb{P}_{H_0}\!\left(|Z| \ge |z_{\mathrm{obs}}|\right) = 2\left(1 - \Phi(|z_{\mathrm{obs}}|)\right)"
        eq3 = r"\mathrm{CI}_{1-\alpha} = \bar{X}_n \pm z_{1-\alpha/2}\frac{\hat{\sigma}}{\sqrt{n}}"
        gap_term = "sqrt(n)"
        gap_latex = r"\mathrm{SE}(\bar{X}_n) = \frac{\sigma}{\text{[\ \ ?\ \ ]}}"
        scratch = (
            f"# First-Principles Statistical Simulation: {title}\n"
            "import numpy as np\n"
            "import matplotlib.pyplot as plt\n\n"
            "rng = np.random.default_rng(7)\n"
            "n, trials = 64, 4000\n"
            "null_means = rng.normal(loc=0.0, scale=1.0, size=(trials, n)).mean(axis=1)\n"
            "z_stats = null_means / (1.0 / np.sqrt(n))\n"
            "z_obs = 2.25\n"
            "emp_p = float(np.mean(np.abs(z_stats) >= abs(z_obs)))\n"
            "print(f'Empirical two-sided p-value at z={z_obs}: {emp_p:.4f}')\n"
            "plt.figure(figsize=(6, 3.8))\n"
            "plt.hist(z_stats, bins=45, density=True, alpha=0.65, color='#3b82f6', label='Null Sampling Dist')\n"
            "plt.axvline(z_obs, color='#ef4444', lw=2, linestyle='--', label=f'z_obs = {z_obs}')\n"
            "plt.axvline(-z_obs, color='#ef4444', lw=2, linestyle='--')\n"
            f"plt.title('{title} — Monte Carlo Null Verification')\n"
            "plt.legend()\n"
            "plt.tight_layout()\n"
            "plt.show()\n"
        )
    elif any(k in lower for k in ("ml", "regression", "svm", "tree", "deep", "neural", "linear", "optim", "calc")):
        plot_family = "logistic_boundary"
        sliders = [
            VisualSliderSpec(key="lr", label="Step Size / Slope w", min_val=0.2, max_val=4.0, step=0.1, default_val=1.5),
            VisualSliderSpec(key="bias", label="Decision Shift b", min_val=-2.5, max_val=2.5, step=0.1, default_val=-0.2),
            VisualSliderSpec(key="reg", label="L2 Regularization lambda", min_val=0.0, max_val=2.0, step=0.05, default_val=0.15),
        ]
        eq1 = r"\mathcal{L}(\mathbf{w}, b) = \frac{1}{N}\sum_{i=1}^{N}\ell\!\left(y_i, \mathbf{w}^T\mathbf{x}_i + b\right) + \frac{\lambda}{2}\|\mathbf{w}\|_2^2"
        eq2 = r"\nabla_{\mathbf{w}}\mathcal{L} = \frac{1}{N}X^T(\hat{\mathbf{p}} - \mathbf{y}) + \lambda\mathbf{w}, \quad \hat{p}_i = \sigma(\mathbf{w}^T\mathbf{x}_i + b)"
        eq3 = r"\mathbf{w}_{t+1} = (1 - \eta\lambda)\mathbf{w}_t - \frac{\eta}{N}X^T(\hat{\mathbf{p}}_t - \mathbf{y})"
        gap_term = "lambda w"
        gap_latex = r"\nabla_{\mathbf{w}}\!\left(\frac{\lambda}{2}\|\mathbf{w}\|_2^2\right) = \text{[\ \ ?\ \ ]}"
        scratch = (
            f"# From-Scratch NumPy Optimization Lab: {title}\n"
            "import numpy as np\n"
            "import matplotlib.pyplot as plt\n\n"
            "rng = np.random.default_rng(11)\n"
            "X0 = rng.normal(-1.1, 0.8, size=(80, 2))\n"
            "X1 = rng.normal(1.2, 0.8, size=(80, 2))\n"
            "X = np.vstack([X0, X1])\n"
            "y = np.hstack([np.zeros(80), np.ones(80)])\n\n"
            "w = np.zeros(2)\n"
            "b, lr, lam = 0.0, 0.25, 0.05\n"
            "losses = []\n"
            "for _ in range(120):\n"
            "    z = X @ w + b\n"
            "    p = 1.0 / (1.0 + np.exp(-np.clip(z, -30, 30)))\n"
            "    loss = -np.mean(y * np.log(p + 1e-9) + (1 - y) * np.log(1 - p + 1e-9)) + 0.5 * lam * np.sum(w**2)\n"
            "    losses.append(float(loss))\n"
            "    w -= lr * ((X.T @ (p - y)) / len(y) + lam * w)\n"
            "    b -= lr * float(np.mean(p - y))\n\n"
            "acc = float(np.mean((1 / (1 + np.exp(-(X @ w + b))) >= 0.5) == y))\n"
            "print(f'Final loss: {losses[-1]:.4f} | Training accuracy: {acc*100:.1f}%')\n"
            "plt.figure(figsize=(6, 3.8))\n"
            "plt.plot(losses, lw=2, color='#10b981')\n"
            f"plt.title('First-Principles Convergence — {title}')\n"
            "plt.xlabel('Gradient Step')\n"
            "plt.ylabel('Regularized Objective L(w, b)')\n"
            "plt.grid(alpha=0.3)\n"
            "plt.tight_layout()\n"
            "plt.show()\n"
        )
    else:
        # DSA, Python, SQL, Core CS, SWE
        plot_family = "gradient_descent_quadratic"
        sliders = [
            VisualSliderSpec(key="n_scale", label="Input Size N (x10^3)", min_val=1.0, max_val=50.0, step=1.0, default_val=15.0),
            VisualSliderSpec(key="cache_factor", label="Hash / Index Constant c", min_val=0.2, max_val=3.0, step=0.1, default_val=1.0),
            VisualSliderSpec(key="window_k", label="Window / Batch Parameter k", min_val=2.0, max_val=32.0, step=1.0, default_val=8.0),
        ]
        eq1 = r"T_{\mathrm{naive}}(N) = \sum_{i=0}^{N-1}\sum_{j=i}^{N-1} c = c\frac{N(N+1)}{2} = \Theta(N^2)"
        eq2 = r"T_{\mathrm{invariant}}(N) = \sum_{r=0}^{N-1} c_1 + \sum_{\ell=0}^{N-1} c_2 \le (c_1 + c_2)N = \Theta(N)"
        eq3 = r"\text{Amortized Cost per Operation} = \frac{1}{N}\sum_{t=1}^{N}\mathrm{cost}(t) = O(1)"
        gap_term = "O(N)"
        gap_latex = r"\text{Monotonic two-pointer / hash-index pass reduces } \Theta(N^2) \longrightarrow \text{[\ \ ?\ \ ]}"
        scratch = (
            f"# First-Principles Complexity & Invariant Verification: {title}\n"
            "import time\n"
            "import numpy as np\n"
            "import matplotlib.pyplot as plt\n\n"
            "sizes = [200, 400, 800, 1400, 2000]\n"
            "quad_ms, lin_ms = [], []\n"
            "rng = np.random.default_rng(3)\n"
            "for n in sizes:\n"
            "    arr = rng.integers(1, 50, size=n).tolist()\n"
            "    k = 12\n"
            "    t0 = time.perf_counter()\n"
            "    best_q = max(sum(arr[i:i+k]) for i in range(n - k + 1))\n"
            "    quad_ms.append((time.perf_counter() - t0) * 1000)\n"
            "    t1 = time.perf_counter()\n"
            "    cur = sum(arr[:k])\n"
            "    best_l = cur\n"
            "    for i in range(k, n):\n"
            "        cur += arr[i] - arr[i - k]\n"
            "        if cur > best_l:\n"
            "            best_l = cur\n"
            "    lin_ms.append((time.perf_counter() - t1) * 1000)\n"
            "    assert best_q == best_l\n\n"
            "print('Verified invariant equality across all sizes! Speedup at N=2000:', round(quad_ms[-1]/max(lin_ms[-1], 1e-6), 2), 'x')\n"
            "plt.figure(figsize=(6, 3.8))\n"
            "plt.plot(sizes, quad_ms, 'o-', label='Recompute Window O(N*k)')\n"
            "plt.plot(sizes, lin_ms, 's-', label='Incremental Invariant O(N)')\n"
            f"plt.title('Empirical Scaling Verification — {title}')\n"
            "plt.xlabel('Input Size N')\n"
            "plt.ylabel('Runtime (ms)')\n"
            "plt.legend()\n"
            "plt.grid(alpha=0.3)\n"
            "plt.tight_layout()\n"
            "plt.show()\n"
        )

    return FirstPrinciplesLessonSchema(
        concept_title=title,
        tagline=f"First-principles rebuild of {title} under track '{track_title}' — zero black-box memorization.",
        intuition_first=(
            f"Before writing a single symbol or calling any library for '{title}', ask: what invariant eliminates redundant work or "
            "separates signal from noise? Just like keeping a running bank balance avoids recounting every rupee from five years ago "
            f"whenever a new transaction arrives, '{title}' preserves exact structural state so decisions scale cleanly and predictably."
        ),
        prerequisites_checklist=PrerequisitesChecklist(
            prerequisite_concepts=prereq_titles or ["Foundational mathematical & programmatic reasoning"],
            readiness_questions=[
                ReadinessQuestion(
                    question=f"What core invariant from '{prereq_titles[0] if prereq_titles else 'basic algebra & discrete logic'}' is assumed here?",
                    quick_answer="Every state transition must preserve a well-defined mathematical invariant on valid inputs.",
                ),
                ReadinessQuestion(
                    question="What happens at degenerate boundary inputs (empty input, N=1, collinear features, or zero variance)?",
                    quick_answer="Explicit guard conditions and regularization prevent division-by-zero or off-by-one corruption.",
                ),
                ReadinessQuestion(
                    question="Can you implement the core mechanism in 25 lines of plain Python/SQL without autocomplete?",
                    quick_answer="Use the Scratch Sandbox tab right after studying the 3-step derivation to prove you can.",
                ),
            ],
        ),
        math_derivation=[
            DerivationStep(
                step_number=1,
                step_title="Baseline Formulation & Cost / Objective Structure",
                latex_equation=eq1,
                symbol_definitions=[
                    "N: sample size or input sequence length",
                    "Primary state/parameter variables defining the exact problem objective",
                ],
                why_this_step_works="Writes down the exact quantity we want to compute or optimize before introducing approximations or shortcuts.",
                geometric_meaning="Maps raw problem observations into a measurable loss, expectation, or work surface.",
            ),
            DerivationStep(
                step_number=2,
                step_title="First-Principles Invariant / Gradient / Reduction Step",
                latex_equation=eq2,
                symbol_definitions=[
                    "Incremental update operator exploiting linearity, monotonicity, or differentiability",
                ],
                why_this_step_works="Reuses shared structure between adjacent steps or parameters instead of recomputing from scratch.",
                geometric_meaning="Follows steepest local descent or maintains a tight bounding window without losing exactness.",
            ),
            DerivationStep(
                step_number=3,
                step_title="Closed-Form Guarantee & Stability / Complexity Bound",
                latex_equation=eq3,
                symbol_definitions=[
                    "Asymptotic / confidence guarantee under bounded noise or worst-case input sequence",
                ],
                why_this_step_works="Bounds total error or total operations across the full horizon.",
                geometric_meaning="Confirms predictable production latency, memory footprint, and generalization stability.",
            ),
        ],
        examples=LessonExamples(
            real_world_analogy=(
                f"Think of '{title}' like an airport security express lane with a rolling tally counter: instead of shutting the terminal "
                "and recounting every passenger inside the building from scratch each minute, the gate updates `+entries - exits` while "
                "flagging statistical spikes the instant they exceed calibrated capacity."
            ),
            worked_numerical_hand_calc=(
                f"Worked Hand Calculation for {title}: Take a tiny 4-element concrete instance x = [2, 5, 1, 8]. "
                "Step 1: Initialize state on element 0 (value = 2). "
                "Step 2: Advance to element 1 (value = 5) -> incremental delta = +3, running aggregate = 7. "
                "Step 3: Advance through [1, 8] -> running state updates in 1 arithmetic operation per step instead of 4x4=16 pairwise checks, "
                "matching the brute-force answer (16) identically."
            ),
            edge_cases_and_counterexamples=(
                "1. Empty / Singleton Inputs (N = 0 or N = 1): Always verify loop bounds and denominator degrees of freedom (N - 1).\n"
                "2. Extreme Outliers / Skewed Distributions: Unnormalized scales can overflow exp(...) or dominate L2 norms.\n"
                "3. Data Leakage / Lookahead Trap: In time-series, anomaly detection, and SQL windowing, never include future rows t+1..T in statistics computed at step t."
            ),
            scratch_python_numpy_code=scratch,
            domain_linked_example=(
                f"Direct application to your May 2027 target tracks ({track_title}): frequently tested in technical fresher rounds "
                "(Applied AI/ML, Fraud & Risk Anomaly Detection, BARC/DRDO/ISRO Scientist interviews) where interviewers ask you to "
                "derive the exact runtime/math trade-off and code a clean solution without IDE autocomplete."
            ),
            interactive_visual_spec=InteractiveVisualSpec(
                title=f"Interactive Parameter Lab — {title}",
                caption="Adjust parameters with the sliders below to observe live response curves, or run the Matplotlib script in the sandbox.",
                plot_family=plot_family,
                sliders=sliders,
                matplotlib_script=scratch,
            ),
        ),
        active_checks=ActiveChecks(
            mcqs=[
                LessonMCQ(
                    question=f"In '{title}', what is the primary first-principles reason to establish a formal invariant before coding?",
                    options=[
                        "To make variable names longer for PEP-8 compliance.",
                        "To guarantee correctness across boundary/degenerate cases while eliminating redundant recomputation.",
                        "Because Python refuses to compile functions without docstrings.",
                        "To force every algorithm to use recursion.",
                    ],
                    correct_index=1,
                    explanation="A verified invariant proves both why the fast update is exact and which boundary preconditions must hold.",
                ),
                LessonMCQ(
                    question="Which subtle mistake invalidates sequential / time-series or fraud-detection pipelines built on this concept?",
                    options=[
                        "Using float64 instead of float32.",
                        "Computing normalization, thresholds, or window aggregates across full train+test future timestamps (target/temporal leakage).",
                        "Writing unit tests before deploying.",
                        "Setting a deterministic random seed.",
                    ],
                    correct_index=1,
                    explanation="Any statistic using future or test rows leaks information unavailable at inference time, inflating offline metrics.",
                ),
                LessonMCQ(
                    question="When an interviewer asks 'When does this method break?', what constitutes a strong 4/5+ engineering answer?",
                    options=[
                        "Saying 'It never breaks because scikit-learn / Python stdlib uses it.'",
                        "Naming the exact violated assumption (e.g., non-monotonicity, collinearity, heavy tails, or memory skew) and proposing the concrete remedy.",
                        "Changing the topic to another algorithm immediately.",
                        "Saying 'We just add more CPU cores.'",
                    ],
                    correct_index=1,
                    explanation="Pinpointing the exact mathematical assumption that breaks—and its concrete fix—demonstrates true first-principles mastery.",
                ),
            ],
            derivation_gap_fill=DerivationGapFill(
                prompt=f"Fill in the key term completing Step 2/3 of the '{title}' derivation:",
                latex_with_blank=gap_latex,
                expected_missing_term=gap_term,
                accepted_aliases=[gap_term.replace(" ", ""), f"\\{gap_term}"],
                hint="Inspect Step 2 and Step 3 in the Math Derivation tab.",
                explanation=f"The missing structural factor is {gap_term}, which governs the scaling/gradient behavior derived above.",
            ),
            feynman_prompt=FeynmanTeachBackPrompt(
                scenario_prompt=(
                    f"Explain '{title}' from scratch in 4–6 crisp sentences as if teaching a smart peer preparing for an AI/ML or "
                    "Scientist-B interview: state the core problem, the mathematical invariant/equation, and one trap to avoid."
                ),
                must_cover_points=[
                    f"Plain-English motivation for why '{title}' is needed.",
                    "The core mathematical update, invariant, or complexity bound.",
                    "At least one concrete edge case, failure mode, or leakage trap and how to guard against it.",
                ],
            ),
        ),
    )
