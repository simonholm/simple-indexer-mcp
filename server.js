#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

// In-memory storage for file analysis
let fileIndex = new Map();

function hashFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', data => hash.update(data));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function listFiles(dir, maxFiles = 50) {
  const results = [];
  try {
    const entries = fs.readdirSync(dir);
    for (const entry of entries) {
      if (results.length >= maxFiles) break; // Limit for safety
      
      const fullPath = path.join(dir, entry);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.isDirectory()) {
          // Skip common directories that shouldn't be indexed
          if (!['node_modules', '.git', '.dxt', 'dist', 'build', '__pycache__'].includes(entry)) {
            results.push(...listFiles(fullPath, maxFiles - results.length));
          }
        } else if (stat.isFile()) {
          // Only index text-like files under 1MB
          const ext = path.extname(entry).toLowerCase();
          if (['.js', '.ts', '.py', '.md', '.txt', '.json', '.yml', '.yaml', '.css', '.html', '.sh'].includes(ext) && stat.size < 1024 * 1024) {
            results.push(fullPath);
          }
        }
      } catch (err) {
        // Skip files we can't access
        continue;
      }
    }
  } catch (error) {
    console.error(`Error reading directory ${dir}:`, error.message);
  }
  return results;
}

async function analyzeWithGemini(filePath) {
  return new Promise((resolve, reject) => {
    const prompt = `Analyze this file and provide a 2-3 sentence summary focusing on what it does and its key components:

File: ${filePath}`;

    const gemini = spawn('gemini', ['-p', prompt], {
      stdio: ['pipe', 'pipe', 'pipe'],
      cwd: process.cwd()
    });

    let output = '';
    let errorOutput = '';

    // Send file content to Gemini
    try {
      const fileContent = fs.readFileSync(filePath, 'utf8');
      gemini.stdin.write(fileContent);
      gemini.stdin.end();
    } catch (error) {
      return reject(new Error(`Cannot read file ${filePath}: ${error.message}`));
    }

    gemini.stdout.on('data', (data) => {
      output += data.toString();
    });

    gemini.stderr.on('data', (data) => {
      errorOutput += data.toString();
    });

    gemini.on('close', (code) => {
      if (code === 0 && output.trim()) {
        const summary = output.trim().substring(0, 300); // Limit summary length
        resolve(summary);
      } else {
        reject(new Error(`Gemini analysis failed: ${errorOutput || 'No output'}`));
      }
    });

    // Timeout after 20 seconds
    setTimeout(() => {
      gemini.kill();
      reject(new Error('Gemini analysis timeout'));
    }, 20000);
  });
}

async function indexDirectory(targetPath) {
  const allFiles = listFiles(targetPath);
  let analyzed = 0;
  let cached = 0;
  let errors = 0;

  for (const file of allFiles) {
    try {
      const hash = await hashFile(file);
      const existing = fileIndex.get(file);

      if (existing && existing.hash === hash) {
        // File unchanged
        cached++;
      } else {
        // File changed or new - analyze with Gemini
        console.error(`Analyzing: ${file}`);
        const summary = await analyzeWithGemini(file);
        fileIndex.set(file, {
          hash: hash,
          summary: summary,
          analyzed: new Date().toISOString(),
          path: file
        });
        analyzed++;
      }
    } catch (error) {
      console.error(`Error processing ${file}:`, error.message);
      errors++;
    }
  }

  return { analyzed, cached, errors, total: allFiles.length };
}

function searchFiles(query) {
  const results = [];
  const queryLower = query.toLowerCase();
  
  for (const [filePath, data] of fileIndex) {
    if (data.summary && data.summary.toLowerCase().includes(queryLower)) {
      results.push({
        path: filePath,
        summary: data.summary,
        analyzed: data.analyzed
      });
    }
  }
  
  return results.slice(0, 10); // Limit results
}

async function handleCallTool(name, args) {
  try {
    if (name === 'status') {
      return {
        jsonrpc: "2.0",
        result: {
          content: [{
            type: "text",
            text: `📊 Indexer Status:\n• Files analyzed: ${fileIndex.size}\n• Extension: Working with real Gemini integration ✅\n• Last update: ${new Date().toLocaleString()}`
          }]
        }
      };
    } else if (name === 'index') {
      const targetPath = args.path || '.';
      const result = await indexDirectory(targetPath);
      return {
        jsonrpc: "2.0",
        result: {
          content: [{
            type: "text",
            text: `📁 Indexed ${targetPath}:\n• ${result.analyzed} files analyzed with Gemini\n• ${result.cached} files cached (unchanged)\n• ${result.errors} errors\n• Total files found: ${result.total}\n✅ Analysis complete!`
          }]
        }
      };
    } else if (name === 'search') {
      const results = searchFiles(args.query);
      if (results.length === 0) {
        return {
          jsonrpc: "2.0",
          result: {
            content: [{
              type: "text",
              text: `🔍 No files found matching "${args.query}"\n\nTry indexing some files first with @index /path/to/directory`
            }]
          }
        };
      }
      
      const resultText = `🔍 Found ${results.length} files matching "${args.query}":\n\n` +
        results.map(f => `**${path.basename(f.path)}**\n${f.summary}\n*${f.path}*`).join('\n\n');
      
      return {
        jsonrpc: "2.0",
        result: {
          content: [{
            type: "text",
            text: resultText
          }]
        }
      };
    }
  } catch (error) {
    return {
      jsonrpc: "2.0",
      error: { code: -32000, message: `Tool error: ${error.message}` }
    };
  }
  
  return {
    jsonrpc: "2.0",
    error: { code: -32601, message: "Unknown tool" }
  };
}

// MCP Server Event Loop
process.stdin.on('data', async (data) => {
  try {
    const msg = JSON.parse(data);
    let response;
    
    if (msg.method === 'initialize') {
      response = {
        jsonrpc: "2.0",
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "simple_indexer", version: "0.2.0" }
        },
        id: msg.id
      };
    } else if (msg.method === 'tools/list') {
      response = {
        jsonrpc: "2.0",
        result: {
          tools: [
            {
              name: "status",
              description: "Show indexer status and file count",
              inputSchema: { type: "object", properties: {} }
            },
            {
              name: "index",
              description: "Index files in directory with Gemini analysis",
              inputSchema: {
                type: "object",
                properties: {
                  path: { type: "string", description: "Directory path to index" }
                },
                required: ["path"]
              }
            },
            {
              name: "search",
              description: "Search indexed file summaries",
              inputSchema: {
                type: "object",
                properties: {
                  query: { type: "string", description: "Search query for file content" }
                },
                required: ["query"]
              }
            }
          ]
        },
        id: msg.id
      };
    } else if (msg.method === 'tools/call') {
      const { name, arguments: args } = msg.params;
      const result = await handleCallTool(name, args);
      result.id = msg.id;
      response = result;
    }
    
    if (response) {
      process.stdout.write(JSON.stringify(response) + '\n');
    }
  } catch (e) {
    process.stdout.write(JSON.stringify({
      jsonrpc: "2.0",
      error: { code: -32700, message: "Parse error" },
      id: null
    }) + '\n');
  }
});

