(function (global) {
  "use strict";

  var TAU = Math.PI * 2;
  var VALUE_POSITIONS = ["top", "bubble", "inside", "none"];
  var DARK_INK = "rgba(18, 15, 23, 0.86)";
  var LIGHT_INK = "rgba(255, 255, 255, 0.94)";

  var DEFAULTS = {
    value: undefined,
    defaultValue: 50,
    startingValue: 0,
    maxValue: 100,
    isStepped: false,
    stepSize: 1,
    onChange: null,
    onChangeEnd: null,
    orientation: "horizontal",
    leftIcon: null,
    rightIcon: null,
    iconPlacement: "outside",
    valuePosition: "top",
    formatValue: null,
    ticks: false,
    thumb: false,
    fillFrom: undefined,
    thickness: 6,
    activeThickness: 12,
    radius: undefined,
    restOpacity: 0.7,
    growOnHover: true,
    maxStretch: 50,
    bounce: 0.5,
    jumpToClick: true,
    wheel: false,
    trackColor: "color-mix(in srgb, currentColor 18%, transparent)",
    rangeColor: "currentColor",
    iconColor: "currentColor",
    contentColor: "currentColor",
    fillContentColor: "auto",
    thumbColor: "#ffffff",
    disabled: false,
    ariaLabel: "Slider",
    className: "",
    style: null,
    readOnly: false
  };

  function clamp(v, a, b) {
    return Math.min(b, Math.max(a, v));
  }

  function decimalsOf(step) {
    var t = String(step);
    return t.indexOf(".") >= 0 ? t.split(".")[1].length : 0;
  }

  function rubber(distance, limit) {
    return limit > 0 ? 2 * (1 / (1 + Math.exp(-distance / limit)) - 0.5) * limit : 0;
  }

  function prefersReduced() {
    return !!(global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  var probe = null;
  function readColor(text) {
    var m = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/.exec(text);
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
    if (!probe) {
      var c = document.createElement("canvas");
      c.width = 1;
      c.height = 1;
      probe = c.getContext("2d", { willReadFrequently: true });
    }
    if (!probe) return null;
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = "#000000";
    probe.fillStyle = text;
    probe.fillRect(0, 0, 1, 1);
    var d = probe.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  }

  function el(tag, cls, parent) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (parent) parent.appendChild(n);
    return n;
  }

  function fillHolder(holder, v) {
    if (holder._v === v && (typeof v !== "object" || v === null)) return;
    holder._v = v;
    holder.textContent = "";
    if (v === null || v === undefined || v === false) return;
    if (typeof Node !== "undefined" && v instanceof Node) holder.appendChild(v.cloneNode(true));
    else if (typeof v === "object" && v.html !== undefined) holder.innerHTML = v.html;
    else holder.textContent = String(v);
  }

  function ElasticSlider(host, options) {
    this.host = host;
    this.o = Object.assign({}, DEFAULTS, options || {});
    this.inner = this.o.defaultValue;
    this.m = {
      p: 0, vp: 0, target: 0, s: 0, vs: 0, side: 1, held: false,
      a: 0, va: 0, goal: 0, length: 0, dragging: false, hovered: false,
      focused: false, raf: 0, last: 0, ready: false
    };
    this.drag = null;
    this.sig = "";
    this.root = null;
    this.ro = null;
    this.wheelTimer = 0;
    this.frame = this.frame.bind(this);
    this.refresh();
  }

  var P = ElasticSlider.prototype;

  P.update = function (patch) {
    Object.assign(this.o, patch || {});
    this.refresh();
  };

  P.setValue = function (v) {
    this.update({ value: v });
  };

  P.destroy = function () {
    cancelAnimationFrame(this.m.raf);
    this.m.raf = 0;
    this.teardown();
  };

  P.teardown = function () {
    if (this.ro) {
      this.ro.disconnect();
      this.ro = null;
    }
    clearTimeout(this.wheelTimer);
    if (this.root && this.root.parentNode) this.root.parentNode.removeChild(this.root);
    this.root = null;
  };

  P.refresh = function () {
    var o = this.o;
    var lo = Math.min(o.startingValue, o.maxValue);
    var hi = Math.max(o.startingValue, o.maxValue);
    var span = hi - lo || 1;
    var step = o.isStepped && o.stepSize > 0 ? o.stepSize : 0;
    this.s = {
      lo: lo, hi: hi, span: span, step: step,
      vertical: o.orientation === "vertical",
      origin: clamp(((o.fillFrom === undefined || o.fillFrom === null ? lo : o.fillFrom) - lo) / span, 0, 1),
      thickness: Math.max(1, o.thickness),
      activeThickness: Math.max(1, o.activeThickness),
      radius: o.radius,
      restOpacity: clamp(o.restOpacity, 0, 1),
      growOnHover: o.growOnHover,
      maxStretch: Math.max(0, o.maxStretch),
      bounce: clamp(o.bounce, 0, 0.95),
      jumpToClick: o.jumpToClick
    };
    var raw = o.value !== undefined ? o.value : this.inner;
    var prev = this.cur;
    this.cur = clamp(raw, lo, hi);
    this.place = VALUE_POSITIONS.indexOf(o.valuePosition) >= 0 ? o.valuePosition : "top";

    var count = step ? Math.round((hi - lo) / step) : 0;
    var tickValues = Array.isArray(o.ticks)
      ? o.ticks
      : o.ticks
        ? count > 0 && count <= 40
          ? Array.from({ length: count + 1 }, function (_, i) { return lo + i * step; })
          : Array.from({ length: 11 }, function (_, i) { return lo + (i / 10) * (hi - lo); })
        : [];
    this.marks = tickValues
      .map(function (t) { return (t - lo) / span; })
      .filter(function (f) { return f > 0.001 && f < 0.999; });

    var sig = JSON.stringify([
      o.orientation, o.iconPlacement, this.place, !!o.thumb, !!o.leftIcon, !!o.rightIcon,
      this.marks, !!o.disabled, !!o.wheel, !!o.readOnly, o.className
    ]);
    if (sig !== this.sig || !this.root) {
      this.sig = sig;
      this.build();
    }
    this.sync(prev);
  };

  P.label = function () {
    var o = this.o;
    if (o.formatValue) return o.formatValue(this.cur);
    return this.s.step ? this.cur.toFixed(decimalsOf(this.s.step)) : String(Math.round(this.cur));
  };

  P.build = function () {
    var self = this;
    var o = this.o;
    var s = this.s;
    var vertical = s.vertical;
    var place = this.place;
    var inside = o.iconPlacement === "inside";
    this.teardown();

    var root = (this.root = el("div"));
    root.className = ["elastic-slider", o.className].filter(Boolean).join(" ");
    root.dataset.orientation = vertical ? "vertical" : "horizontal";
    if (o.disabled) root.dataset.disabled = "";
    root.addEventListener("pointerenter", function () {
      self.m.hovered = true;
      self.autoInk();
      self.refreshGoal();
    });
    root.addEventListener("pointerleave", function () {
      self.m.hovered = false;
      self.refreshGoal();
    });

    this.labelEls = [];
    this.leftEls = [];
    this.rightEls = [];

    if (place === "top") {
      var v = el("span", "elastic-slider__value", root);
      v.setAttribute("aria-hidden", "true");
      this.labelEls.push(v);
    }

    var body = (this.bodyEl = el("div", "elastic-slider__body", root));

    this.startIcon = null;
    this.endIcon = null;
    if (!inside && o.leftIcon) {
      this.startIcon = el("span", "elastic-slider__icon", body);
      this.startIcon.setAttribute("aria-hidden", "true");
      this.leftEls.push(el("span", "elastic-slider__icon-inner", this.startIcon));
    }

    var hit = (this.hit = el("div", "elastic-slider__hit", body));
    hit.setAttribute("role", "slider");
    hit.tabIndex = o.disabled || o.readOnly ? -1 : 0;
    hit.setAttribute("aria-orientation", vertical ? "vertical" : "horizontal");
    if (o.disabled) hit.setAttribute("aria-disabled", "true");
    if (o.readOnly) hit.setAttribute("aria-readonly", "true");

    var marksFor = function (cls, parent) {
      self.marks.forEach(function (f) {
        var t = el("span", cls, parent);
        if (vertical) t.style.bottom = f * 100 + "%";
        else t.style.left = f * 100 + "%";
      });
    };
    var startOn = inside && o.leftIcon;
    var endOn = place === "inside" || (inside && o.rightIcon);
    var contentFor = function (cls, parent) {
      if (!startOn && !endOn) return;
      var c = el("span", cls, parent);
      var a = el("span", "", c);
      var b = el("span", "", c);
      if (startOn) self.leftEls.push(a);
      if (place === "inside") self.labelEls.push(b);
      else if (inside && o.rightIcon) self.rightEls.push(b);
    };

    var track = (this.track = el("div", "elastic-slider__track", hit));
    marksFor("elastic-slider__tick", track);
    contentFor("elastic-slider__content", track);
    var range = (this.range = el("div", "elastic-slider__range", track));
    marksFor("elastic-slider__tick elastic-slider__tick--fill", range);
    contentFor("elastic-slider__content elastic-slider__content--fill", range);

    this.thumbEl = null;
    this.bubbleEl = null;
    if (o.thumb) {
      this.thumbEl = el("span", "elastic-slider__thumb", hit);
      this.thumbEl.setAttribute("aria-hidden", "true");
    }
    if (place === "bubble") {
      this.bubbleEl = el("span", "elastic-slider__bubble", hit);
      this.bubbleEl.setAttribute("aria-hidden", "true");
      var bt = el("span", "elastic-slider__bubble-text", this.bubbleEl);
      this.labelEls.push(bt);
    }

    if (!inside && o.rightIcon) {
      this.endIcon = el("span", "elastic-slider__icon", body);
      this.endIcon.setAttribute("aria-hidden", "true");
      this.rightEls.push(el("span", "elastic-slider__icon-inner", this.endIcon));
    }

    hit.addEventListener("pointerdown", function (e) { self.onPointerDown(e); });
    hit.addEventListener("pointermove", function (e) {
      if (!self.drag || self.drag.id !== e.pointerId) return;
      self.follow(e);
    });
    hit.addEventListener("pointerup", function () { self.release(); });
    hit.addEventListener("pointercancel", function () { self.release(); });
    hit.addEventListener("lostpointercapture", function () { self.release(); });
    hit.addEventListener("keydown", function (e) { self.onKeyDown(e); });
    hit.addEventListener("focus", function (e) {
      self.m.focused = e.currentTarget.matches(":focus-visible");
      self.refreshGoal();
    });
    hit.addEventListener("blur", function () {
      self.m.focused = false;
      self.refreshGoal();
    });
    if (o.wheel && !o.disabled && !o.readOnly) {
      hit.addEventListener("wheel", function (e) { self.onWheel(e); }, { passive: false });
    }

    this.host.appendChild(root);

    var measure = function () {
      self.m.length = self.s.vertical ? hit.clientHeight : hit.clientWidth;
      self.paint();
    };
    measure();
    if (typeof ResizeObserver !== "undefined") {
      this.ro = new ResizeObserver(measure);
      this.ro.observe(hit);
    }
  };

  P.sync = function (prev) {
    var o = this.o;
    var s = this.s;
    var m = this.m;
    var root = this.root;
    if (!root) return;
    var thumbSize = clamp(s.activeThickness + 6, 16, 28);
    var st = root.style;
    st.setProperty("--elastic-slider-track", o.trackColor);
    st.setProperty("--elastic-slider-range", o.rangeColor);
    st.setProperty("--elastic-slider-icon", o.iconColor);
    st.setProperty("--elastic-slider-content", o.contentColor);
    if (o.fillContentColor !== "auto") st.setProperty("--elastic-slider-fill-content", o.fillContentColor);
    else st.removeProperty("--elastic-slider-fill-content");
    st.setProperty("--elastic-slider-thumb", o.thumbColor);
    st.setProperty("--elastic-slider-thumb-size", thumbSize + "px");
    st.setProperty("--elastic-slider-hit", Math.max(34, o.thickness, o.activeThickness) + "px");
    st.setProperty("--elastic-slider-pad", Math.max(8, Math.round(o.thickness * 0.32)) + "px");
    st.setProperty(
      "--elastic-slider-bubble-offset",
      ((o.thumb ? thumbSize * 1.12 : o.activeThickness) / 2 + 8) + "px"
    );
    if (o.radius !== undefined) st.setProperty("--elastic-slider-radius", o.radius + "px");
    else st.removeProperty("--elastic-slider-radius");
    if (o.style) Object.keys(o.style).forEach(function (k) { st.setProperty(k, o.style[k]); });

    this.renderLabel();
    var l = o.leftIcon;
    var r = o.rightIcon;
    this.leftEls.forEach(function (h) { fillHolder(h, l); });
    this.rightEls.forEach(function (h) { fillHolder(h, r); });

    var fraction = (this.cur - s.lo) / s.span;
    if (!m.dragging) m.target = fraction;
    if (!m.ready) {
      m.ready = true;
      m.p = fraction;
    } else if (prev !== this.cur || !m.raf) {
      this.kick();
    }
    this.autoInk();
    this.paint();
    this.refreshGoal();
  };

  P.renderLabel = function () {
    var text = this.label();
    this.labelEls.forEach(function (n) {
      if (n.textContent !== text) n.textContent = text;
    });
    if (this.hit) {
      this.hit.setAttribute("aria-label", this.o.ariaLabel);
      this.hit.setAttribute("aria-valuemin", this.s.lo);
      this.hit.setAttribute("aria-valuemax", this.s.hi);
      this.hit.setAttribute("aria-valuenow", this.cur);
      this.hit.setAttribute("aria-valuetext", text);
    }
  };

  P.snap = function (raw) {
    var s = this.s;
    var next = clamp(raw, s.lo, s.hi);
    if (s.step) next = clamp(s.lo + Math.round((next - s.lo) / s.step) * s.step, s.lo, s.hi);
    return Number(next.toFixed(10));
  };

  P.paint = function () {
    var m = this.m;
    var s = this.s;
    var track = this.track;
    var range = this.range;
    if (!track || !range) return;
    var thick = s.thickness + (s.activeThickness - s.thickness) * m.a;
    track.style.width = s.vertical ? thick.toFixed(2) + "px" : "";
    track.style.height = s.vertical ? "" : thick.toFixed(2) + "px";
    track.style.setProperty("--elastic-slider-reveal", clamp((thick - 14) / 10, 0, 1).toFixed(3));
    var length = Math.max(1, m.length);
    var along = 1 + m.s / length;
    var across = 1 - 0.22 * clamp(m.s / Math.max(1, s.maxStretch), -1, 1);
    var atEnd = m.side > 0;
    track.style.transformOrigin = s.vertical ? (atEnd ? "50% 100%" : "50% 0%") : atEnd ? "0% 50%" : "100% 50%";
    var scaleX = s.vertical ? across : along;
    var scaleY = s.vertical ? along : across;
    track.style.transform = "scale(" + scaleX.toFixed(4) + ", " + scaleY.toFixed(4) + ")";
    track.style.setProperty(
      "--elastic-slider-unscale",
      "scale(" + (1 / scaleX).toFixed(4) + ", " + (1 / scaleY).toFixed(4) + ")"
    );
    var p = clamp(m.p, 0, 1);
    var from = (Math.min(s.origin, p) * 100).toFixed(3);
    var to = ((1 - Math.max(s.origin, p)) * 100).toFixed(3);
    var round = (s.radius === undefined ? thick / 2 : s.radius).toFixed(2);
    range.style.clipPath = s.vertical
      ? "inset(" + to + "% 0 " + from + "% 0 round " + round + "px)"
      : "inset(0 " + to + "% 0 " + from + "% round " + round + "px)";
    var position = atEnd ? p * length * along : length - (1 - p) * length * along;
    var shift = s.vertical
      ? "translate3d(0, " + (-position).toFixed(2) + "px, 0)"
      : "translate3d(" + position.toFixed(2) + "px, 0, 0)";
    if (this.thumbEl) this.thumbEl.style.transform = shift + " scale(" + (1 + 0.12 * m.a).toFixed(3) + ")";
    if (this.bubbleEl) {
      var center = s.vertical ? "translate(0, 50%)" : "translate(-50%, 0)";
      this.bubbleEl.style.transform = shift + " " + center + " scale(" + (0.7 + 0.3 * m.a).toFixed(3) + ")";
      this.bubbleEl.style.opacity = clamp(m.a * 1.4 - 0.2, 0, 1).toFixed(3);
    }
    var startShift = atEnd ? 0 : m.s;
    var endShift = atEnd ? m.s : 0;
    var iconScale = (1 + 0.08 * m.a).toFixed(3);
    if (this.startIcon) {
      this.startIcon.style.transform = s.vertical
        ? "translate3d(0, " + startShift.toFixed(2) + "px, 0) scale(" + iconScale + ")"
        : "translate3d(" + (-startShift).toFixed(2) + "px, 0, 0) scale(" + iconScale + ")";
    }
    if (this.endIcon) {
      this.endIcon.style.transform = s.vertical
        ? "translate3d(0, " + (-endShift).toFixed(2) + "px, 0) scale(" + iconScale + ")"
        : "translate3d(" + endShift.toFixed(2) + "px, 0, 0) scale(" + iconScale + ")";
    }
    if (this.bodyEl) {
      this.bodyEl.style.opacity = s.restOpacity < 1 ? (s.restOpacity + (1 - s.restOpacity) * m.a).toFixed(3) : "";
    }
  };

  P.frame = function (now) {
    var m = this.m;
    var s = this.s;
    m.raf = 0;
    var elapsed = clamp((now - m.last) / 1000, 0, 1 / 20);
    m.last = now;
    if (prefersReduced()) {
      m.p = m.target;
      m.vp = 0;
      if (!m.held) {
        m.s = 0;
        m.vs = 0;
      }
      m.a = m.goal;
      m.va = 0;
    } else {
      var steps = Math.max(1, Math.ceil(elapsed / (1 / 240)));
      var dt = elapsed / steps;
      var fillOmega = TAU / (m.dragging ? 0.09 : 0.3);
      var fillZeta = m.dragging ? 1 : 0.86;
      var stretchOmega = TAU / 0.42;
      var stretchZeta = 1 - 0.9 * s.bounce;
      var activeOmega = TAU / 0.32;
      for (var i = 0; i < steps; i++) {
        m.vp += (-fillOmega * fillOmega * (m.p - m.target) - 2 * fillZeta * fillOmega * m.vp) * dt;
        m.p += m.vp * dt;
        if (!m.held) {
          m.vs += (-stretchOmega * stretchOmega * m.s - 2 * stretchZeta * stretchOmega * m.vs) * dt;
          m.s += m.vs * dt;
        }
        m.va += (-activeOmega * activeOmega * (m.a - m.goal) - 2 * 0.9 * activeOmega * m.va) * dt;
        m.a += m.va * dt;
      }
    }
    var settled =
      Math.abs(m.p - m.target) < 0.0004 &&
      Math.abs(m.vp) < 0.002 &&
      (m.held || (Math.abs(m.s) < 0.05 && Math.abs(m.vs) < 0.5)) &&
      Math.abs(m.a - m.goal) < 0.002 &&
      Math.abs(m.va) < 0.005;
    if (settled) {
      m.p = m.target;
      m.vp = 0;
      m.a = m.goal;
      m.va = 0;
      if (!m.held) {
        m.s = 0;
        m.vs = 0;
      }
    }
    this.paint();
    if (!settled || m.dragging) m.raf = requestAnimationFrame(this.frame);
  };

  P.kick = function () {
    var m = this.m;
    if (m.raf) return;
    m.last = performance.now();
    m.raf = requestAnimationFrame(this.frame);
  };

  P.autoInk = function () {
    var root = this.root;
    var range = this.range;
    if (!root || !range || this.o.fillContentColor !== "auto") return;
    var color = readColor(getComputedStyle(range).backgroundColor);
    var ink =
      !color || color[3] < 0.5
        ? "var(--elastic-slider-content)"
        : (0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2]) / 255 > 0.55
          ? DARK_INK
          : LIGHT_INK;
    root.style.setProperty("--elastic-slider-fill-content", ink);
  };

  P.refreshGoal = function () {
    var m = this.m;
    m.goal = (m.hovered && this.s.growOnHover) || m.dragging || m.focused ? 1 : 0;
    this.kick();
  };

  P.pulse = function (side) {
    var holder = side > 0 ? this.endIcon : this.startIcon;
    var icon = holder && holder.firstElementChild;
    if (!icon || !icon.animate || prefersReduced()) return;
    icon.animate([{ transform: "scale(1)" }, { transform: "scale(1.35)" }, { transform: "scale(1)" }], {
      duration: 280,
      easing: "cubic-bezier(0.2, 0.8, 0.2, 1)"
    });
  };

  P.bump = function (side) {
    var m = this.m;
    var s = this.s;
    if (!s.maxStretch || m.held || Math.abs(m.vs) > 40 || Math.abs(m.s) > 2) return;
    m.side = side;
    m.vs = s.maxStretch * 5.5;
    this.pulse(side);
    this.kick();
  };

  P.commit = function (next) {
    var s = this.s;
    this.m.target = (next - s.lo) / s.span;
    this.kick();
    if (next === this.cur) return;
    this.cur = next;
    if (this.o.value === undefined) this.inner = next;
    this.renderLabel();
    if (this.o.onChange) this.o.onChange(next);
  };

  P.preview = function (next) {
    this.m.target = (next - this.s.lo) / this.s.span;
    this.kick();
  };

  P.user = function (next) {
    if (this.o.readOnly) this.preview(next);
    else this.commit(next);
  };

  P.along = function (e) {
    var r = this.hit.getBoundingClientRect();
    var len = this.m.length;
    if (this.s.vertical) return ((r.bottom - e.clientY) / (r.height || 1)) * len;
    return ((e.clientX - r.left) / (r.width || 1)) * len;
  };

  P.follow = function (e) {
    var d = this.drag;
    if (!d) return;
    var m = this.m;
    var s = this.s;
    var length = Math.max(1, m.length);
    var position = this.along(e);
    var fraction = d.from === null ? position / length : d.from + (position - d.origin) / length;
    var over = fraction < 0 ? -fraction * length : fraction > 1 ? (fraction - 1) * length : 0;
    if (over > 0 && s.maxStretch > 0) {
      var side = fraction < 0 ? -1 : 1;
      if (!m.held || m.side !== side) this.pulse(side);
      m.held = true;
      m.side = side;
      m.s = rubber(over, s.maxStretch);
      m.vs = 0;
    } else if (m.held) {
      m.held = false;
    }
    this.user(this.snap(s.lo + clamp(fraction, 0, 1) * s.span));
  };

  P.onPointerDown = function (e) {
    var hit = this.hit;
    if (this.o.disabled || e.button !== 0 || !hit) return;
    hit.setPointerCapture(e.pointerId);
    var m = this.m;
    var s = this.s;
    this.drag = { id: e.pointerId, origin: this.along(e), from: s.jumpToClick ? null : m.target };
    m.dragging = true;
    hit.setAttribute("data-dragging", "");
    this.refreshGoal();
    if (s.jumpToClick) {
      this.user(this.snap(s.lo + clamp(this.along(e) / Math.max(1, m.length), 0, 1) * s.span));
    }
  };

  P.release = function () {
    if (!this.drag) return;
    var m = this.m;
    this.drag = null;
    m.dragging = false;
    m.held = false;
    if (this.hit) this.hit.removeAttribute("data-dragging");
    if (this.o.readOnly) {
      m.target = (this.cur - this.s.lo) / this.s.span;
      this.kick();
    }
    this.refreshGoal();
    if (!this.o.readOnly && this.o.onChangeEnd) this.o.onChangeEnd(this.cur);
  };

  P.onKeyDown = function (e) {
    var o = this.o;
    if (o.disabled || o.readOnly) return;
    var s = this.s;
    var unit = s.step || s.span / 100;
    var large = Math.max(unit, s.span / 10);
    var now = this.cur;
    var keys = {
      ArrowRight: now + unit, ArrowUp: now + unit,
      ArrowLeft: now - unit, ArrowDown: now - unit,
      PageUp: now + large, PageDown: now - large,
      Home: s.lo, End: s.hi
    };
    if (!(e.key in keys)) return;
    e.preventDefault();
    var wanted = keys[e.key];
    var next = this.snap(wanted);
    if (next === now) {
      if (wanted !== now) this.bump(wanted > now ? 1 : -1);
      return;
    }
    this.commit(next);
    if (o.onChangeEnd) o.onChangeEnd(next);
  };

  P.onWheel = function (e) {
    e.preventDefault();
    var self = this;
    var s = this.s;
    var delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? -e.deltaY : e.deltaX;
    if (!delta) return;
    var amount = s.step ? Math.sign(delta) * s.step : (delta * s.span) / 800;
    var next = this.snap(this.cur + amount);
    if (next === this.cur) {
      this.bump(Math.sign(delta));
      return;
    }
    this.commit(next);
    clearTimeout(this.wheelTimer);
    this.wheelTimer = setTimeout(function () {
      if (self.o.onChangeEnd) self.o.onChangeEnd(self.cur);
    }, 200);
  };

  global.ElasticSlider = ElasticSlider;
})(window);
