const TYPE_MAP = {
  python: {
    int: 'int', 'int[]': 'List[int]', long: 'int', 'long[]': 'List[int]',
    double: 'float', 'double[]': 'List[float]',
    String: 'str', 'String[]': 'List[str]',
    boolean: 'bool', 'boolean[]': 'List[bool]',
    char: 'str', 'char[]': 'List[str]',
    'int[][]': 'List[List[int]]', 'long[][]': 'List[List[int]]',
    'double[][]': 'List[List[float]]', 'String[][]': 'List[List[str]]',
    'boolean[][]': 'List[List[bool]]', 'char[][]': 'List[List[str]]',
    void: 'None',
  },
  javascript: {
    int: 'number', 'int[]': 'number[]', long: 'number', 'long[]': 'number[]',
    double: 'number', 'double[]': 'number[]',
    String: 'string', 'String[]': 'string[]',
    boolean: 'boolean', 'boolean[]': 'boolean[]',
    char: 'string', 'char[]': 'string[]',
    'int[][]': 'number[][]', 'long[][]': 'number[][]',
    'double[][]': 'number[][]', 'String[][]': 'string[][]',
    'boolean[][]': 'boolean[][]', 'char[][]': 'string[][]',
    void: 'void',
  },
  java: {
    int: 'int', 'int[]': 'int[]', long: 'long', 'long[]': 'long[]',
    double: 'double', 'double[]': 'double[]',
    String: 'String', 'String[]': 'String[]',
    boolean: 'boolean', 'boolean[]': 'boolean[]',
    char: 'char', 'char[]': 'char[]',
    'int[][]': 'int[][]', 'long[][]': 'long[][]',
    'double[][]': 'double[][]', 'String[][]': 'String[][]',
    'boolean[][]': 'boolean[][]', 'char[][]': 'char[][]',
    void: 'void',
  },
  cpp: {
    int: 'int', 'int[]': 'vector<int>', long: 'long long', 'long[]': 'vector<long long>',
    double: 'double', 'double[]': 'vector<double>',
    String: 'string', 'String[]': 'vector<string>',
    boolean: 'bool', 'boolean[]': 'vector<bool>',
    char: 'char', 'char[]': 'vector<char>',
    'int[][]': 'vector<vector<int>>', 'long[][]': 'vector<vector<long long>>',
    'double[][]': 'vector<vector<double>>', 'String[][]': 'vector<vector<string>>',
    'boolean[][]': 'vector<vector<bool>>', 'char[][]': 'vector<vector<char>>',
    void: 'void',
  },
  c: {
    int: 'int', 'int[]': 'int*', long: 'long', 'long[]': 'long*',
    double: 'double', 'double[]': 'double*',
    String: 'char*', 'String[]': 'char**',
    boolean: 'int', 'boolean[]': 'int*',
    char: 'char', 'char[]': 'char*',
    'int[][]': 'int**', 'long[][]': 'long**', 'double[][]': 'double**',
    'String[][]': 'char***', 'boolean[][]': 'int**', 'char[][]': 'char**',
    void: 'void',
  },
};

export const RETURN_TYPES = ['int', 'int[]', 'long', 'long[]', 'double', 'double[]', 'String', 'String[]', 'boolean', 'boolean[]', 'char', 'char[]', 'int[][]', 'long[][]', 'double[][]', 'String[][]', 'boolean[][]', 'char[][]', 'void'];
export const PARAM_TYPES = ['int', 'int[]', 'long', 'long[]', 'double', 'double[]', 'String', 'String[]', 'boolean', 'boolean[]', 'char', 'char[]', 'int[][]', 'long[][]', 'double[][]', 'String[][]', 'boolean[][]', 'char[][]'];

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

// Same rules as the server (apps/api src/domain/testValidation.js). Returns
// the first problem, or null when the signature can be saved. A signature
// whose name is undefined means the function template is switched off.
export function signatureError(signature) {
  if (!signature || signature.name === undefined) return null;
  const name = signature.name.trim();
  if (!name) return 'Function name cannot be empty.';
  if (!IDENTIFIER.test(name)) return 'Function name must start with a letter or underscore and contain only letters, digits and underscores.';
  for (const [i, param] of (signature.params || []).entries()) {
    if (!IDENTIFIER.test((param.name || '').trim())) return `Parameter ${i + 1} needs a valid name.`;
    if (!PARAM_TYPES.includes(param.type)) return `Parameter ${i + 1} needs a type.`;
  }
  return null;
}

function mapType(type, lang) {
  return TYPE_MAP[lang]?.[type] || type;
}

function paramsStr(params, lang) {
  if (lang === 'python') {
    const mapped = params.map((p) => `${p.name}: ${mapType(p.type, 'python')}`);
    return mapped.join(', ');
  }
  if (lang === 'c') {
    // Classify by logical type: String is char* but scalar (no length),
    // arrays take a _len, matrices take _rows/_cols. Must match the
    // calling convention in the server's wrapperGenerator.cWrapper.
    const mapped = params.map((p) => {
      const type = mapType(p.type, 'c');
      if (p.type?.endsWith('[][]')) {
        return `${type} ${p.name}, int ${p.name}_rows, int ${p.name}_cols`;
      }
      if (p.type?.endsWith('[]')) {
        return `${type} ${p.name}, int ${p.name}_len`;
      }
      return `${type} ${p.name}`;
    });
    return mapped.join(', ');
  }
  const mapped = params.map((p) => `${mapType(p.type, lang)} ${p.name}`);
  return mapped.join(', ');
}

function returnStr(type, lang) {
  if (lang === 'python') {
    const r = mapType(type, 'python');
    return r === 'None' ? '' : ` -> ${r}`;
  }
  return '';
}

export function generateTemplates(signature) {
  if (!signature || !signature.name) return {};

  const { returnType = 'void', name, params = [] } = signature;
  const p = (lang) => paramsStr(params, lang);
  const r = (lang) => returnStr(returnType, lang);
  // C array/matrix returns report their size through trailing out-params
  // (the wrapper must match: see server wrapperGenerator.cWrapper).
  const cOut = returnType?.endsWith('[][]')
    ? 'int* out_rows, int* out_cols'
    : returnType?.endsWith('[]') ? 'int* out_len' : '';
  const cParams = p('c') && cOut ? `${p('c')}, ${cOut}` : p('c') || cOut;

  const templates = {};

  templates.python = `def ${name}(${p('python')})${r('python')}:
    # write your code below`;

  templates.javascript = `function ${name}(${p('javascript')}) {
    // write your code below
}`;

  templates.java = `class Solution {
    public ${mapType(returnType, 'java')} ${name}(${p('java')}) {
        // write your code below
    }
}`;

  templates.cpp = `#include <bits/stdc++.h>
using namespace std;

${mapType(returnType, 'cpp')} ${name}(${p('cpp')}) {
    // write your code below
}`;

  templates.c = `#include <stdio.h>
#include <stdlib.h>
#include <string.h>

${mapType(returnType, 'c')} ${name}(${cParams}) {
    // write your code below
}`;

  return templates;
}
