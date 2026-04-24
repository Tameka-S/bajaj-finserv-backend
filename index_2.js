const express = require("express");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

// ── Identity ────────────────────────────────────────────────────────────────
const USER_ID = "tameka_01032006";     
const EMAIL_ID = "tn3115@srmist.edu.in"; 
const COLLEGE_ROLL = "RA2311028020012";    

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Validate a single entry.
 * Rules: trim → must match /^[A-Z]->[A-Z]$/ (single uppercase on each side,
 *        separator exactly "->", no self-loop A->A).
 */
function isValidEntry(raw) {
  const s = raw.trim();
  return /^[A-Z]->[A-Z]$/.test(s) && s[0] !== s[3];
}

/**
 * Parse valid, deduped edges and return { validEdges, invalidEntries, duplicateEdges }.
 */
function parseInput(data) {
  const invalidEntries = [];
  const duplicateEdges = [];
  const seenEdges = new Set();
  const validEdges = [];

  for (const raw of data) {
    const s = typeof raw === "string" ? raw.trim() : String(raw).trim();

    if (!isValidEntry(s)) {
      invalidEntries.push(raw); // push original (pre-trim) per spec sample
      continue;
    }

    if (seenEdges.has(s)) {
      // Only push once to duplicate_edges regardless of repetition count
      if (!duplicateEdges.includes(s)) duplicateEdges.push(s);
    } else {
      seenEdges.add(s);
      validEdges.push(s);
    }
  }

  return { validEdges, invalidEntries, duplicateEdges };
}

/**
 * Build adjacency: parent → [children] respecting diamond rule (first-parent wins).
 * Returns { adj, childParent, allNodes }
 */
function buildAdjacency(validEdges) {
  const adj = {};       // node → [children]
  const childParent = {}; // child → first parent that claimed it
  const allNodes = new Set();

  for (const edge of validEdges) {
    const [parent, child] = edge.split("->");
    allNodes.add(parent);
    allNodes.add(child);

    if (!adj[parent]) adj[parent] = [];

    // Diamond rule: if child already has a parent, silently discard this edge
    if (childParent[child] !== undefined) continue;

    childParent[child] = parent;
    adj[parent].push(child);
  }

  // Ensure every node has an entry in adj (even if no children)
  for (const n of allNodes) {
    if (!adj[n]) adj[n] = [];
  }

  return { adj, childParent, allNodes };
}

/**
 * Find connected components using union-find on allNodes + edges.
 */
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

/**
 * Detect cycle within a component using DFS.
 */
function hasCycle(nodes, adj) {
  const visited = new Set();
  const stack = new Set();

  function dfs(node) {
    visited.add(node);
    stack.add(node);
    for (const child of (adj[node] || [])) {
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

/**
 * Build nested tree object rooted at `node`.
 */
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

/**
 * Calculate depth (longest root-to-leaf node count).
 */
function calcDepth(node, adj, visited = new Set()) {
  if (visited.has(node)) return 1;
  visited.add(node);
  const children = adj[node] || [];
  if (children.length === 0) return 1;
  return 1 + Math.max(...children.map((c) => calcDepth(c, adj, new Set(visited))));
}

/**
 * Main processing logic.
 */
function process(data) {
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

    // Find root: node in this component that is never a child
    const candidates = component.filter((n) => childParent[n] === undefined);

    let root;
    if (candidates.length === 0) {
      // Pure cycle — use lexicographically smallest
      root = [...component].sort()[0];
    } else {
      // Lexicographically smallest root if multiple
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

      // Track largest tree (tiebreak: lex smaller root)
      if (
        depth > largestDepth ||
        (depth === largestDepth && root < largestRoot)
      ) {
        largestDepth = depth;
        largestRoot = root;
      }
    }
  }

  // Sort hierarchies: non-cyclic first by root lex, then cyclic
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

// ── Route ────────────────────────────────────────────────────────────────────
app.post("/bfhl", (req, res) => {
  const { data } = req.body;

  if (!Array.isArray(data)) {
    return res.status(400).json({ error: "Request body must have a 'data' array." });
  }

  try {
    const result = process(data);
    return res.json(result);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Internal server error." });
  }
});

app.get("/", (req, res) => res.send("BFHL API is running. POST to /bfhl"));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
