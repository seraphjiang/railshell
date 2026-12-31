import { EditorView, basicSetup } from "codemirror";
import { EditorState, Compartment } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { indentWithTab } from "@codemirror/commands";
import { python } from "@codemirror/lang-python";
import { javascript } from "@codemirror/lang-javascript";
import { html } from "@codemirror/lang-html";
import { markdown } from "@codemirror/lang-markdown";
import { json } from "@codemirror/lang-json";
import { css } from "@codemirror/lang-css";
import { yaml } from "@codemirror/lang-yaml";
import { StreamLanguage } from "@codemirror/language";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { nginx } from "@codemirror/legacy-modes/mode/nginx";
import { oneDark } from "@codemirror/theme-one-dark";
import { marked } from "marked";
import { diffLines } from "diff";
const langs = { py: python, js: javascript, mjs: javascript, ts: () => javascript({ typescript: true }), html: html, htm: html,
  md: markdown, json: json, css: css, yaml: yaml, yml: yaml,
  sh: () => StreamLanguage.define(shell), bash: () => StreamLanguage.define(shell), conf: () => StreamLanguage.define(nginx) };
window.RSEditor = { EditorView, EditorState, Compartment, keymap, indentWithTab, basicSetup, oneDark, langs, marked, diffLines };
