(() => {
  const expressionEl = document.getElementById("expression");
  const resultEl = document.getElementById("result");
  const keypadEl = document.querySelector(".keypad");

  const FUNC_NAMES = ["sin", "cos", "tan", "log", "ln", "√"];
  const BINARY_OPS = new Set(["+", "-", "×", "÷", "^"]);

  class CalcError extends Error {
    constructor(message) {
      super(message);
      this.name = "CalcError";
    }
  }

  const state = {
    expression: "",
    lastResult: "0",
    justEvaluated: false,
    errorMessage: "",
  };

  /* -------------------- Tokenizer -------------------- */

  function tokenize(input) {
    const tokens = [];
    let i = 0;

    while (i < input.length) {
      const ch = input[i];

      if (/\s/.test(ch)) {
        i += 1;
        continue;
      }

      // Number (supports decimals and uppercase scientific notation E from previous results)
      if (/\d/.test(ch) || (ch === "." && /\d/.test(input[i + 1] || ""))) {
        const rest = input.slice(i);
        const match = rest.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:E[+-]?\d+)?/);
        if (!match) {
          throw new CalcError("Invalid expression");
        }
        const num = Number(match[0]);
        if (Number.isNaN(num)) {
          throw new CalcError("Invalid expression");
        }
        tokens.push({ type: "NUMBER", value: num });
        i += match[0].length;
        continue;
      }

      if (ch === ".") {
        throw new CalcError("Invalid expression");
      }

      // Named functions (sin, cos, tan, log, ln, √)
      const matchedFunc = FUNC_NAMES.find((fn) => input.startsWith(fn, i));
      if (matchedFunc) {
        tokens.push({ type: "FUNC", value: matchedFunc });
        i += matchedFunc.length;
        continue;
      }

      // Constants
      if (ch === "π") {
        tokens.push({ type: "CONST", value: Math.PI });
        i += 1;
        continue;
      }
      if (ch === "e") {
        tokens.push({ type: "CONST", value: Math.E });
        i += 1;
        continue;
      }

      // Parentheses
      if (ch === "(") {
        tokens.push({ type: "LPAREN", value: "(" });
        i += 1;
        continue;
      }
      if (ch === ")") {
        tokens.push({ type: "RPAREN", value: ")" });
        i += 1;
        continue;
      }

      // Postfix operators
      if (ch === "²" || ch === "%") {
        tokens.push({ type: "POSTFIX", value: ch });
        i += 1;
        continue;
      }

      // Binary / unary operators
      if (BINARY_OPS.has(ch)) {
        tokens.push({ type: "OP", value: ch });
        i += 1;
        continue;
      }

      throw new CalcError("Invalid expression");
    }

    return tokens;
  }

  /* -------------------- Recursive-Descent Parser -------------------- */

  function degreesToRadians(deg) {
    return (deg * Math.PI) / 180;
  }

  function cleanTrigZero(value) {
    return Math.abs(value) < 1e-12 ? 0 : value;
  }

  function applyFunction(name, arg) {
    if (!Number.isFinite(arg)) {
      throw new CalcError("Math Error");
    }

    switch (name) {
      case "sin":
        return cleanTrigZero(Math.sin(degreesToRadians(arg)));
      case "cos":
        return cleanTrigZero(Math.cos(degreesToRadians(arg)));
      case "tan": {
        const mod = ((arg % 180) + 180) % 180;
        if (Math.abs(mod - 90) < 1e-10) {
          throw new CalcError("Math Error");
        }
        return cleanTrigZero(Math.tan(degreesToRadians(arg)));
      }
      case "log":
        if (arg <= 0) {
          throw new CalcError("Math Error");
        }
        return Math.log10(arg);
      case "ln":
        if (arg <= 0) {
          throw new CalcError("Math Error");
        }
        return Math.log(arg);
      case "√":
        if (arg < 0) {
          throw new CalcError("Math Error");
        }
        return Math.sqrt(arg);
      default:
        throw new CalcError("Invalid expression");
    }
  }

  function evaluateExpression(expr) {
    const tokens = tokenize(expr);
    if (tokens.length === 0) {
      return 0;
    }

    let pos = 0;
    const peek = () => tokens[pos] || null;
    const consume = () => tokens[pos++];

    function canStartImplicitFactor(token) {
      if (!token) return false;
      return (
        token.type === "LPAREN" ||
        token.type === "FUNC" ||
        token.type === "CONST" ||
        token.type === "NUMBER"
      );
    }

    function parseExpression() {
      let value = parseTerm();
      while (peek() && peek().type === "OP" && (peek().value === "+" || peek().value === "-")) {
        const op = consume().value;
        const right = parseTerm();
        value = op === "+" ? value + right : value - right;
      }
      return value;
    }

    function parseTerm() {
      let value = parseUnary();

      while (peek()) {
        const next = peek();
        if (next.type === "OP" && (next.value === "×" || next.value === "÷")) {
          const op = consume().value;
          const right = parseUnary();
          if (op === "÷") {
            if (right === 0) {
              throw new CalcError("Can't divide by 0");
            }
            value /= right;
          } else {
            value *= right;
          }
        } else if (canStartImplicitFactor(next)) {
          // Implicit multiplication: 2π, 2(3+4), 2sin(30), (2)(3), πe
          const right = parseUnary();
          value *= right;
        } else {
          break;
        }
      }

      return value;
    }

    function parseUnary() {
      const next = peek();
      if (next && next.type === "OP" && (next.value === "+" || next.value === "-")) {
        const op = consume().value;
        const val = parseUnary();
        return op === "-" ? -val : val;
      }
      return parsePower();
    }

    function parsePower() {
      let base = parsePostfix();
      if (peek() && peek().type === "OP" && peek().value === "^") {
        consume();
        const exponent = parseUnary();
        const powered = Math.pow(base, exponent);
        if (!Number.isFinite(powered)) {
          throw new CalcError("Math Error");
        }
        return powered;
      }
      return base;
    }

    function parsePostfix() {
      let value = parsePrimary();
      while (peek() && peek().type === "POSTFIX") {
        const op = consume().value;
        if (op === "²") {
          value = Math.pow(value, 2);
        } else if (op === "%") {
          value = value / 100;
        }
        if (!Number.isFinite(value)) {
          throw new CalcError("Math Error");
        }
      }
      return value;
    }

    function parsePrimary() {
      const token = peek();
      if (!token) {
        throw new CalcError("Invalid expression");
      }

      if (token.type === "NUMBER" || token.type === "CONST") {
        consume();
        return token.value;
      }

      if (token.type === "LPAREN") {
        consume();
        if (peek() && peek().type === "RPAREN") {
          throw new CalcError("Invalid expression");
        }
        const inner = parseExpression();
        const closing = peek();
        if (!closing || closing.type !== "RPAREN") {
          throw new CalcError("Invalid expression");
        }
        consume();
        return inner;
      }

      if (token.type === "FUNC") {
        consume();
        if (peek() && peek().type === "LPAREN") {
          consume();
          if (peek() && peek().type === "RPAREN") {
            throw new CalcError("Invalid expression");
          }
          const arg = parseExpression();
          const closing = peek();
          if (!closing || closing.type !== "RPAREN") {
            throw new CalcError("Invalid expression");
          }
          consume();
          return applyFunction(token.value, arg);
        }

        // Allow √ followed directly by a value if typed without brackets
        if (token.value === "√") {
          const arg = parsePrimary();
          return applyFunction("√", arg);
        }

        throw new CalcError("Invalid expression");
      }

      throw new CalcError("Invalid expression");
    }

    const result = parseExpression();
    if (pos < tokens.length || !Number.isFinite(result)) {
      throw new CalcError(Number.isFinite(result) ? "Invalid expression" : "Math Error");
    }
    return result;
  }

  /* -------------------- Formatting -------------------- */

  function formatNumber(value) {
    if (!Number.isFinite(value)) {
      throw new CalcError("Math Error");
    }
    if (Object.is(value, -0) || value === 0) {
      return "0";
    }

    const rounded = Number(value.toPrecision(12));
    if (Math.abs(rounded) >= 1e13 || (Math.abs(rounded) > 0 && Math.abs(rounded) < 1e-9)) {
      // Use uppercase E so it never collides with Euler's constant 'e'
      return rounded.toExponential(6).replace(/\.?0+e/, "E").replace("e", "E");
    }
    return String(rounded);
  }

  /* -------------------- Input & Editing Helpers -------------------- */

  function lastChar(str) {
    return str.slice(-1);
  }

  function endsWithValue(expr) {
    if (!expr) return false;
    const ch = lastChar(expr);
    return /[\d)πe²%]/.test(ch);
  }

  function currentNumberHasDecimal(expr) {
    const match = expr.match(/(?:\d+(?:\.\d*)?|\.\d+)$/);
    return match ? match[0].includes(".") : false;
  }

  function countUnmatchedParens(expr) {
    let open = 0;
    for (const ch of expr) {
      if (ch === "(") open += 1;
      else if (ch === ")") open -= 1;
    }
    return open;
  }

  function clearErrorIfNeeded() {
    if (state.errorMessage) {
      state.errorMessage = "";
      state.expression = "";
      state.lastResult = "0";
      state.justEvaluated = false;
    }
  }

  function handleDigit(digit) {
    clearErrorIfNeeded();
    if (state.justEvaluated) {
      state.expression = digit;
      state.justEvaluated = false;
    } else {
      // Avoid leading multiple zeros like 00
      if (state.expression === "0") {
        state.expression = digit;
      } else {
        state.expression += digit;
      }
    }
    render();
  }

  function handleDecimal() {
    clearErrorIfNeeded();
    if (state.justEvaluated) {
      state.expression = "0.";
      state.justEvaluated = false;
      render();
      return;
    }

    if (currentNumberHasDecimal(state.expression)) {
      return;
    }

    const ch = lastChar(state.expression);
    if (!state.expression || BINARY_OPS.has(ch) || ch === "(") {
      state.expression += "0.";
    } else if (/[)πe²%]/.test(ch)) {
      state.expression += "×0.";
    } else {
      state.expression += ".";
    }
    render();
  }

  function handleInsert(text) {
    clearErrorIfNeeded();

    if (text === ")") {
      if (state.justEvaluated) {
        return;
      }
      if (countUnmatchedParens(state.expression) <= 0) {
        return;
      }
      const ch = lastChar(state.expression);
      if (!ch || BINARY_OPS.has(ch) || ch === "(") {
        return;
      }
      state.expression += ")";
      render();
      return;
    }

    // For sin(, cos(, tan(, log(, ln(, √(, (, π, e
    if (state.justEvaluated) {
      state.expression = text;
      state.justEvaluated = false;
    } else {
      state.expression += text;
    }
    render();
  }

  function handleOperator(op) {
    clearErrorIfNeeded();

    if (state.justEvaluated) {
      state.expression = state.lastResult + op;
      state.justEvaluated = false;
      render();
      return;
    }

    if (!state.expression) {
      if (op === "-") {
        state.expression = "-";
        render();
      }
      return;
    }

    const ch = lastChar(state.expression);

    if (ch === "(") {
      if (op === "-") {
        state.expression += "-";
        render();
      }
      return;
    }

    if (BINARY_OPS.has(ch)) {
      // Allow negative exponent or negative factor like 2^-3 or 5×-2
      if (op === "-" && (ch === "^" || ch === "×" || ch === "÷")) {
        state.expression += "-";
      } else if (state.expression.length > 1) {
        const prev = state.expression[state.expression.length - 2];
        if (ch === "-" && (prev === "(" || prev === "^" || prev === "×" || prev === "÷")) {
          return;
        }
        state.expression = state.expression.slice(0, -1) + op;
      }
      render();
      return;
    }

    state.expression += op;
    render();
  }

  function handlePostfix(symbol) {
    clearErrorIfNeeded();

    if (state.justEvaluated) {
      state.expression = state.lastResult + symbol;
      state.justEvaluated = false;
      render();
      return;
    }

    if (!endsWithValue(state.expression)) {
      return;
    }

    state.expression += symbol;
    render();
  }

  function handleDelete() {
    if (state.errorMessage) {
      handleClear();
      return;
    }

    if (state.justEvaluated) {
      state.justEvaluated = false;
    }

    if (!state.expression) {
      return;
    }

    // Remove full function tokens like "sin(" in one DEL press
    const funcWithParen = FUNC_NAMES.find((fn) => state.expression.endsWith(`${fn}(`));
    if (funcWithParen) {
      state.expression = state.expression.slice(0, -(funcWithParen.length + 1));
    } else {
      state.expression = state.expression.slice(0, -1);
    }

    render();
  }

  function handleClear() {
    state.expression = "";
    state.lastResult = "0";
    state.justEvaluated = false;
    state.errorMessage = "";
    render();
  }

  function handleEquals() {
    if (!state.expression) {
      state.lastResult = "0";
      render();
      return;
    }

    const exprToEval = state.expression;
    try {
      const value = evaluateExpression(exprToEval);
      const formatted = formatNumber(value);
      state.lastResult = formatted;
      state.errorMessage = "";
      state.justEvaluated = true;
      expressionEl.textContent = `${exprToEval} =`;
      updateResultDisplay(formatted, false);
    } catch (err) {
      state.errorMessage = err instanceof CalcError ? err.message : "Invalid expression";
      state.justEvaluated = false;
      expressionEl.textContent = `${exprToEval} =`;
      updateResultDisplay(state.errorMessage, true);
    }
  }

  /* -------------------- Display Rendering -------------------- */

  function updateResultDisplay(text, isError) {
    resultEl.textContent = text;
    resultEl.classList.remove("medium", "small", "error");

    if (isError) {
      resultEl.classList.add("error");
      return;
    }

    if (text.length > 15) {
      resultEl.classList.add("small");
    } else if (text.length > 10) {
      resultEl.classList.add("medium");
    }
  }

  function render() {
    expressionEl.textContent = state.expression || "0";
    expressionEl.scrollLeft = expressionEl.scrollWidth;

    if (state.errorMessage) {
      updateResultDisplay(state.errorMessage, true);
      return;
    }

    if (!state.expression) {
      state.lastResult = "0";
      updateResultDisplay("0", false);
      return;
    }

    // Show live preview when current expression is valid and complete
    try {
      const preview = formatNumber(evaluateExpression(state.expression));
      state.lastResult = preview;
      updateResultDisplay(preview, false);
    } catch {
      // Mid-typing incomplete expression: keep display clean without flashing errors
      updateResultDisplay(state.lastResult, false);
    }
  }

  /* -------------------- Event Listeners -------------------- */

  function flashButton(selector) {
    const button = document.querySelector(selector);
    if (!button) return;
    button.classList.add("is-pressed");
    setTimeout(() => button.classList.remove("is-pressed"), 120);
  }

  keypadEl.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;

    if (button.dataset.digit !== undefined) {
      handleDigit(button.dataset.digit);
      return;
    }

    if (button.dataset.insert !== undefined) {
      handleInsert(button.dataset.insert);
      return;
    }

    if (button.dataset.operator !== undefined) {
      handleOperator(button.dataset.operator);
      return;
    }

    switch (button.dataset.action) {
      case "decimal":
        handleDecimal();
        break;
      case "square":
        handlePostfix("²");
        break;
      case "percent":
        handlePostfix("%");
        break;
      case "delete":
        handleDelete();
        break;
      case "clear":
        handleClear();
        break;
      case "equals":
        handleEquals();
        break;
      default:
        break;
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    const { key } = event;

    if (/^[0-9]$/.test(key)) {
      handleDigit(key);
      flashButton(`[data-digit="${key}"]`);
      return;
    }

    if (key === ".") {
      handleDecimal();
      flashButton('[data-action="decimal"]');
      return;
    }

    if (key === "+") {
      event.preventDefault();
      handleOperator("+");
      flashButton('[data-operator="+"]');
      return;
    }

    if (key === "-") {
      event.preventDefault();
      handleOperator("-");
      flashButton('[data-operator="-"]');
      return;
    }

    if (key === "*") {
      event.preventDefault();
      handleOperator("×");
      flashButton('[data-operator="×"]');
      return;
    }

    if (key === "/") {
      event.preventDefault();
      handleOperator("÷");
      flashButton('[data-operator="÷"]');
      return;
    }

    if (key === "^") {
      event.preventDefault();
      handleOperator("^");
      flashButton('[data-operator="^"]');
      return;
    }

    if (key === "%") {
      handlePostfix("%");
      flashButton('[data-action="percent"]');
      return;
    }

    if (key === "(" || key === ")") {
      handleInsert(key);
      flashButton(`[data-insert="${key}"]`);
      return;
    }

    if (key === "Enter" || key === "=") {
      event.preventDefault();
      handleEquals();
      flashButton('[data-action="equals"]');
      return;
    }

    if (key === "Backspace") {
      event.preventDefault();
      handleDelete();
      flashButton('[data-action="delete"]');
      return;
    }

    if (key === "Escape") {
      handleClear();
      flashButton('[data-action="clear"]');
      return;
    }

    const lower = key.toLowerCase();
    const shortcutMap = {
      s: "sin(",
      c: "cos(",
      t: "tan(",
      l: "log(",
      n: "ln(",
      r: "√(",
      p: "π",
      e: "e",
    };

    if (shortcutMap[lower]) {
      const insertVal = shortcutMap[lower];
      handleInsert(insertVal);
      flashButton(`[data-insert="${insertVal}"]`);
    }
  });

  render();
})();
