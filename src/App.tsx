import { motion, useScroll, useSpring, useTransform } from "framer-motion";
import { useEffect, useState } from "react";
import "./App.css";
import { GopherNetwork } from "./GopherNetwork";

const ease = [0.16, 1, 0.3, 1] as const;

const NODE_LABELS = [
  "Origin",
  "The problem",
  "The product",
  "How it works",
  "Outcomes",
  "Early access",
];

/* Draws the hairline rule above a section head as it scrolls into view */
function HeadRule() {
  return (
    <motion.span
      className="head-rule"
      initial={{ scaleX: 0 }}
      whileInView={{ scaleX: 1 }}
      viewport={{ once: true, margin: "-12%" }}
      transition={{ duration: 1.1, ease }}
    />
  );
}

const capabilities = [
  {
    label: "Source",
    copy: "Find qualified suppliers across MRO, raw materials, and specialty parts — ranked by price, lead time, and reliability.",
  },
  {
    label: "Negotiate",
    copy: "Run competitive RFQs automatically. Surface markups, consolidate orders, and lock better terms without the email ping-pong.",
  },
  {
    label: "Approve",
    copy: "Route purchases through your existing controls. Audit trails stay intact. Buyers stay in the loop — without becoming the bottleneck.",
  },
  {
    label: "Deliver",
    copy: "Track POs to the dock. Flag delays before they idle a line. Keep operations moving with fewer expedites and fewer surprises.",
  },
];

const frictions = [
  {
    num: "01",
    title: "Quotes take weeks",
    copy: "Buyers chase suppliers across inboxes while production waits on parts that should have shipped yesterday.",
  },
  {
    num: "02",
    title: "Prices quietly inflate",
    copy: "Without continuous benchmarking, preferred vendors drift above market — and nobody notices until the quarter closes.",
  },
  {
    num: "03",
    title: "Tribal knowledge walks out",
    copy: "Who to call, what to pay, which substitute works — it lives in someone’s head, not in a system the plant can trust.",
  },
];

const steps = [
  {
    num: "01",
    title: "Connect your spend",
    copy: "Import catalogs, vendor lists, and recent POs. Gopher learns your specs, constraints, and approved suppliers.",
  },
  {
    num: "02",
    title: "Issue the need",
    copy: "Describe the part, the qty, the date. Gopher drafts the RFQ, reaches suppliers, and compares responses in one thread.",
  },
  {
    num: "03",
    title: "Buy with confidence",
    copy: "Review a clear recommendation. Approve once. Gopher places the order and watches it through to receipt.",
  },
];

function App() {
  const { scrollY, scrollYProgress } = useScroll();
  const smoothScrollY = useSpring(scrollY, {
    stiffness: 60,
    damping: 20,
    mass: 0.4,
    restDelta: 0.5,
  });
  const introOpacity = useTransform(scrollYProgress, [0, 0.02, 0.08], [1, 1, 0]);
  const introY = useTransform(scrollYProgress, [0, 0.08], [0, -60]);
  const railScale = useTransform(scrollYProgress, [0, 1], [0, 1]);

  const [activeNode, setActiveNode] = useState(0);

  useEffect(() => {
    const els = Array.from(document.querySelectorAll("[data-network-node]"));
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActiveNode(els.indexOf(entry.target));
        });
      },
      { rootMargin: "-35% 0px -55% 0px" },
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="page">
      <GopherNetwork scrollY={smoothScrollY} />

      <header className="nav">
        <a className="nav-brand" href="#top" aria-label="Gopher home">
          Gopher
        </a>
        <nav className="nav-links" aria-label="Primary">
          <a href="#problem">Problem</a>
          <a href="#product">Product</a>
          <a href="#how">How it works</a>
        </nav>
        <a className="nav-cta" href="#request">
          Request access
        </a>
      </header>

      <div className="page-progress" aria-hidden="true">
        <span>Route</span>
        <div className="page-progress-track">
          <motion.div className="page-progress-fill" style={{ scaleY: railScale }} />
        </div>
        <span>06</span>
      </div>

      <div className="node-hud" aria-hidden="true">
        <span className="node-hud-index">
          {String(activeNode + 1).padStart(2, "0")} / 06
        </span>
        <motion.span
          key={activeNode}
          className="node-hud-label"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease }}
        >
          {NODE_LABELS[activeNode]}
        </motion.span>
      </div>

      <main id="top">
        <section className="hero">
          {/* Dedicated origin dock — keeps the gopher off the headline */}
          <span
            className="network-origin"
            data-network-node
            data-network-origin
            aria-hidden="true"
          />
          <motion.div
            className="hero-intro"
            style={{ opacity: introOpacity, y: introY }}
          >
            <motion.p
              className="hero-kicker"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.9, ease }}
            >
              Autonomous industrial procurement
            </motion.p>
            <h1>
              <span className="line-mask">
                <motion.span
                  className="line-inner"
                  initial={{ y: "115%" }}
                  animate={{ y: "0%" }}
                  transition={{ duration: 1.05, delay: 0.12, ease }}
                >
                  Put your supply chain
                </motion.span>
              </span>
              <span className="line-mask">
                <motion.span
                  className="line-inner"
                  initial={{ y: "115%" }}
                  animate={{ y: "0%" }}
                  transition={{ duration: 1.05, delay: 0.26, ease }}
                >
                  <em>in motion.</em>
                </motion.span>
              </span>
            </h1>
            <motion.p
              className="hero-support"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.9, delay: 0.24, ease }}
            >
              Gopher finds the route from need to dock — across every supplier,
              marketplace, quote, and constraint. Follow it down.
            </motion.p>
            <motion.div
              className="hero-actions"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.85, delay: 0.36, ease }}
            >
              <a className="btn-primary" href="#request">
                Request access
              </a>
              <a className="btn-ghost" href="#problem">
                Follow the gopher
                <span aria-hidden="true">↓</span>
              </a>
            </motion.div>
          </motion.div>
        </section>

        <section className="section problem" id="problem">
          <div className="section-inner">
            <motion.div
              className="section-head"
              initial={{ opacity: 0, y: 32 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-12%" }}
              transition={{ duration: 0.8, ease }}
            >
              <HeadRule />
              <p className="eyebrow">02 — The problem</p>
              <h2 data-network-node>
                Manufacturing still buys like it’s 1998 —
                <em> with 2026 prices.</em>
              </h2>
              <p className="lede">
                Every delayed quote, inflated invoice, and tribal vendor habit
                compounds into idle machines, missed shipments, and margins that
                quietly erode.
              </p>
            </motion.div>

            <ul className="friction-list">
              {frictions.map((item, i) => (
                <motion.li
                  key={item.num}
                  initial={{ opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-8%" }}
                  transition={{ duration: 0.7, delay: i * 0.08, ease }}
                >
                  <span className="friction-num">{item.num}</span>
                  <div>
                    <h3>{item.title}</h3>
                    <p>{item.copy}</p>
                  </div>
                </motion.li>
              ))}
            </ul>
          </div>
        </section>

        <section className="section product" id="product">
          <div className="section-inner">
            <motion.div
              className="section-head align-right"
              initial={{ opacity: 0, y: 32 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-12%" }}
              transition={{ duration: 0.8, ease }}
            >
              <HeadRule />
              <p className="eyebrow">03 — The product</p>
              <h2 data-network-node>
                A procurement agent that works the night shift.
              </h2>
              <p className="lede">
                Gopher sources, negotiates, and tracks industrial purchases so
                your team spends time on exceptions — not inboxes.
              </p>
            </motion.div>

            <ul className="capability-list">
              {capabilities.map((item, i) => (
                <motion.li
                  key={item.label}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-6%" }}
                  transition={{ duration: 0.65, delay: i * 0.06, ease }}
                >
                  <a href="#request" className="capability-row">
                    <span className="capability-label">{item.label}</span>
                    <span className="capability-copy">{item.copy}</span>
                    <span className="capability-arrow" aria-hidden="true">
                      →
                    </span>
                  </a>
                </motion.li>
              ))}
            </ul>
          </div>
        </section>

        <section className="section how" id="how">
          <div className="section-inner">
            <motion.div
              className="section-head"
              initial={{ opacity: 0, y: 32 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-12%" }}
              transition={{ duration: 0.8, ease }}
            >
              <HeadRule />
              <p className="eyebrow">04 — How it works</p>
              <h2 data-network-node>From need to dock in three moves.</h2>
            </motion.div>

            <ol className="steps">
              {steps.map((step, i) => (
                <motion.li
                  key={step.num}
                  initial={{ opacity: 0, y: 28 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-8%" }}
                  transition={{ duration: 0.7, delay: i * 0.1, ease }}
                >
                  <span className="step-num">{step.num}</span>
                  <h3>{step.title}</h3>
                  <p>{step.copy}</p>
                </motion.li>
              ))}
            </ol>
          </div>
        </section>

        <section className="section outcomes">
          <div className="section-inner outcomes-grid">
            <div>
              <motion.p
                className="eyebrow"
                initial={{ opacity: 0 }}
                whileInView={{ opacity: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.7, ease }}
              >
                05 — Outcomes
              </motion.p>
              <motion.p
                className="outcomes-kicker"
                data-network-node
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.7, ease }}
              >
                Built for plants that measure time in downtime.
              </motion.p>
            </div>
            <div className="outcomes-metrics">
              {[
                { value: "Days → hours", label: "RFQ cycle time" },
                { value: "Lower landed cost", label: "Across MRO & materials" },
                { value: "Full audit trail", label: "Every quote, every PO" },
              ].map((metric, i) => (
                <motion.div
                  key={metric.label}
                  className="metric"
                  initial={{ opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.7, delay: i * 0.08, ease }}
                >
                  <p className="metric-value">{metric.value}</p>
                  <p className="metric-label">{metric.label}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        <section className="section request" id="request">
          <div className="section-inner request-inner align-right">
            <motion.div
              initial={{ opacity: 0, y: 28 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.85, ease }}
            >
              <HeadRule />
              <p className="eyebrow">06 — Early access</p>
              <h2 data-network-node>
                Stop overpaying for parts that keep your plant alive.
              </h2>
              <p className="lede">
                We’re onboarding U.S. manufacturers and industrial operators.
                Tell us how you buy today — we’ll show you what Gopher changes.
              </p>
              <a
                className="btn-primary"
                href="mailto:hello@gopher.ai?subject=Gopher%20access%20request"
              >
                Request access
              </a>
            </motion.div>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <p className="footer-brand">Gopher</p>
          <p className="footer-note">
            Procurement agent AI for industrial operators.
            <br />
            Built in the United States.
          </p>
          <div className="footer-meta">
            <span>© {new Date().getFullYear()} Gopher</span>
            <a href="mailto:hello@gopher.ai">hello@gopher.ai</a>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
