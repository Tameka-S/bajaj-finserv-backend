const express = require("express");
const cors = require("cors");
const path = require("path");

const app = express();
app.use(cors());
app.use(express.json());

// ── Serve frontend from ../frontend ──────────────────────────────────────────
app.use(express.static(path.join(__dirname, "..", "frontend")));

// ── Identity ────────────────────────────────────────────────────────────────
const USER_ID = "tameka_01032006";
const EMAIL_ID = "tn3115@srmist.edu.in";
const COLLEGE_ROLL = "RA2311028020012";

// ── Helpers ──────────────────────────────────────────────────────────────────

function isValidEntry(raw) {
  const s = raw.trim();
  return /^[A-Z]->[A-Z]$/.test(s) && s[0] !== s[3];
}

function parseInput(data) {
  const invalidEntries = [];
  const duplicateEdges = [];
  const seenEdges = new Set();
  const validEdges = [];

  for (const raw of data) {
    const s = typeof raw === "string" ? raw.trim() : String(raw).trim();
    if (!isValidEntry(s)) {
      invalidEntries.push(raw);
      continue;
    }
    if (seenEdges.has(s)) {
      if (!duplicateEdges.includes(s)) duplicateEdges.push(s);
    } else {
      seenEdges.add(s);
      validEdges.push(s);
    }
  }
  return { validEdges, invalidEntries, duplicateEdges };
}

function buildAdjacency(validEdges) {
  const adj = {};
  const childParent = {};
  const allNodes = new Set();

  for (const edge of validEdges) {
    const [parent, child] = edge.split("->");
    allNodes.add(parent);
    allNodes.add(child);
    if (!adj[parent]) adj[parent] = [];
    if (childParent[child] !== undefined) continue;
    childParent[child] = parent;
    adj[parent].push(child);
  }
  for (const n of allNodes) {
    if (!adj[n]) adj[n] = [];
  }
  return { adj, childParent, allNodes };
}

function findComponents(allNodes, validEdges) {
  const parent = {};
  for (const n of allNodes) parent[n] = n;
  function find(x) {
    if (parent[x] !== x) parent[x] = find(parent[x]);
    return parent[x];
  }
  function union(a, b) {
    parent[find(a)] = find(b);
  }
  for (const edge of validEdges) {
    const [p, c] = edge.split("->");
    union(p, c);
  }
  const groups = {};
  for (const n of allNodes) {
    const root = find(n);
    if (!groups[root]) groups[root] = new Set();
    groups[root].add(n);
  }
  return Object.values(groups).map((s) => [...s]);
}

function hasCycle(nodes, adj) {
  const visited = new Set();
  const stack = new Set();
  function dfs(node) {
    visited.add(node);
    stack.add(node);
    for (const child of adj[node] || []) {
      if (!visited.has(child)) {
        if (dfs(child)) return true;
      } else if (stack.has(child)) {
        return true;
      }
    }
    stack.delete(node);
    return false;
  }
  for (const n of nodes) {
    if (!visited.has(n)) {
      if (dfs(n)) return true;
    }
  }
  return false;
}

function buildTree(node, adj, visited = new Set()) {
  if (visited.has(node)) return {};
  visited.add(node);
  const children = adj[node] || [];
  const obj = {};
  for (const child of children) {
    obj[child] = buildTree(child, adj, visited);
  }
  return obj;
}

function calcDepth(node, adj, visited = new Set()) {
  if (visited.has(node)) return 1;
  visited.add(node);
  const children = adj[node] || [];
  if (children.length === 0) return 1;
  return 1 + Math.max(...children.map((c) => calcDepth(c, adj, new Set(visited))));
}

function processData(data) {
  const { validEdges, invalidEntries, duplicateEdges } = parseInput(data);
  const { adj, childParent, allNodes } = buildAdjacency(validEdges);

  if (allNodes.size === 0) {
    return {
      user_id: USER_ID,
      email_id: EMAIL_ID,
      college_roll_number: COLLEGE_ROLL,
      hierarchies: [],
      invalid_entries: invalidEntries,
      duplicate_edges: duplicateEdges,
      summary: { total_trees: 0, total_cycles: 0, largest_tree_root: "" },
    };
  }

  const components = findComponents(allNodes, validEdges);
  const hierarchies = [];
  let totalTrees = 0;
  let totalCycles = 0;
  let largestRoot = "";
  let largestDepth = -1;

  for (const component of components) {
    const cyclic = hasCycle(component, adj);
    const candidates = component.filter((n) => childParent[n] === undefined);

    let root;
    if (candidates.length === 0) {
      root = [...component].sort()[0];
    } else {
      root = candidates.sort()[0];
    }

    if (cyclic) {
      totalCycles++;
      hierarchies.push({ root, tree: {}, has_cycle: true });
    } else {
      totalTrees++;
      const tree = { [root]: buildTree(root, adj) };
      const depth = calcDepth(root, adj);
      hierarchies.push({ root, tree, depth });
      if (depth > largestDepth || (depth === largestDepth && root < largestRoot)) {
        largestDepth = depth;
        largestRoot = root;
      }
    }
  }

  hierarchies.sort((a, b) => {
    if (!a.has_cycle && !b.has_cycle) return a.root < b.root ? -1 : 1;
    if (a.has_cycle && b.has_cycle) return a.root < b.root ? -1 : 1;
    return a.has_cycle ? 1 : -1;
  });

  return {
    user_id: USER_ID,
    email_id: EMAIL_ID,
    college_roll_number: COLLEGE_ROLL,
    hierarchies,
    invalid_entries: invalidEntries,
    duplicate_edges: duplicateEdges,
    summary: {
      total_trees: totalTrees,
      total_cycles: totalCycles,
      largest_tree_root: largestRoot,
    },
  };
}

// ── API Route ────────────────────────────────────────────────────────────────
app.post("/bfhl", (req, res) => {
  const { data } = req.body;
  if (!Array.isArray(data)) {
    return res.status(400).json({ error: "Request body must have a 'data' array." });
  }
  try {
    const result = processData(data);
    return res.json(result);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Internal server error." });
  }
});

// ── Start ────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
