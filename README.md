# Simple Indexer MCP

A Model Context Protocol (MCP) server that provides file indexing and search capabilities using Google Gemini AI.

## Overview

This was my first MCP implementation, created before the official Claude filesystem extension with write permissions. It demonstrates:

- Custom MCP server development in Node.js
- Integration with Google Gemini CLI for AI-powered file analysis
- File hashing and caching to avoid re-analyzing unchanged files
- JSON-RPC protocol implementation

## Features

- **File Indexing**: Recursively scans directories and analyzes text files
- **AI Analysis**: Uses Gemini to create summaries of file contents  
- **Smart Caching**: Hash-based system to skip unchanged files
- **Search Functionality**: Query indexed files by content summary
- **File Filtering**: Only processes relevant file types under size limits

## Tools

- `status` - Show indexer status and file count
- `index` - Index files in a directory with Gemini analysis  
- `search` - Search indexed file summaries

## Installation

1. Ensure you have [Gemini CLI](https://github.com/google-gemini/gemini-cli) installed
2. Install dependencies: `npm install`
3. Configure as MCP server in Claude settings

## Configuration

The server expects a Gemini CLI installation available in PATH. File analysis is limited to:
- Text-based files (.js, .ts, .py, .md, .txt, .json, .yml, .css, .html, .sh)
- Files under 1MB in size
- Maximum 50 files per indexing operation

## Known Issues & Fixes

**Original Issue**: Debug output was contaminating JSON-RPC stdout communication.
**Fix Applied**: Changed `console.log` to `console.error` for debug messages.

## Historical Context

This implementation predates the official Claude filesystem extensions and represents an early exploration of:
- Custom MCP server development
- AI-powered file analysis integration
- Protocol compliance challenges and solutions

## Files

- `server.js` - Main MCP server implementation
- `package.json` - Node.js package configuration
- `manifest.json` - MCP extension manifest
- `config.json` - Extension configuration

## Development Notes

Built as a learning exercise in MCP development, this server demonstrates both the possibilities and challenges of creating custom Claude extensions before official filesystem support was available.
