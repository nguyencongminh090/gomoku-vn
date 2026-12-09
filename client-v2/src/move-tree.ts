/**
 * move-tree.ts — typed port of client/js/move-tree.js (v1 client/ is frozen).
 * Same coordinate labels (A..Z including I, bottom-up rows), cell values (0/1/2/-1/-2),
 * tree navigation, variation editing, and JSON serialization.
 */

export type MoveColor = 'BLACK' | 'WHITE';

export interface TreeMove {
  x: number;
  y: number;
  color: MoveColor;
}

export interface WallCell {
  x: number;
  y: number;
}

export interface PortalPair {
  a?: { x: number; y: number };
  b?: { x: number; y: number };
}

export interface MoveTreeOpts {
  boardSize?: number;
  walls?: WallCell[];
  portals?: PortalPair[];
}

export interface SerializedMoveNode {
  move: TreeMove | null;
  comment?: string;
  children?: SerializedMoveNode[];
}

export interface SerializedMoveTree {
  boardSize: number;
  walls: WallCell[];
  portals: PortalPair[];
  tree: SerializedMoveNode;
}

const COL_LABELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function coordToLabel(x: number, y: number, boardSize: number): string {
  const col = x >= 0 && x < COL_LABELS.length ? COL_LABELS[x] : '?';
  const row = boardSize - y;
  return `${col}${row}`;
}

let nodeIdCounter = 0;

export class MoveNode {
  readonly id: number;
  readonly move: TreeMove | null;
  readonly parent: MoveNode | null;
  readonly children: MoveNode[] = [];
  comment = '';
  readonly boardSize: number;
  readonly depth: number;

  constructor(move: TreeMove | null, parent: MoveNode | null = null, boardSize?: number) {
    this.id = ++nodeIdCounter;
    this.move = move;
    this.parent = parent;
    this.boardSize = boardSize !== undefined ? boardSize : (parent ? parent.boardSize : 17);
    this.depth = parent ? parent.depth + 1 : 0;
  }

  get isRoot(): boolean { return this.move === null; }
  get isLeaf(): boolean { return this.children.length === 0; }
  get isVariation(): boolean { return !!this.parent && this.parent.children[0] !== this; }
  get variationIndex(): number { return this.parent ? this.parent.children.indexOf(this) : 0; }

  get label(): string {
    if (!this.move) return 'Root';
    const coord = coordToLabel(this.move.x, this.move.y, this.boardSize);
    if (!this.isVariation) return `${this.depth}.${coord}`;
    const letter = String.fromCharCode(96 + this.variationIndex);
    return `${this.depth}${letter}.${coord}`;
  }

  get shortLabel(): string {
    if (!this.move) return '⊙';
    return coordToLabel(this.move.x, this.move.y, this.boardSize);
  }
}

export class MoveTree {
  readonly boardSize: number;
  readonly root: MoveNode;
  currentNode: MoveNode;
  readonly walls: WallCell[];
  readonly portals: PortalPair[];

  constructor(opts: MoveTreeOpts = {}) {
    this.boardSize = opts.boardSize || 17;
    this.root = new MoveNode(null, null, this.boardSize);
    this.currentNode = this.root;
    this.walls = opts.walls || [];
    this.portals = opts.portals || [];
  }

  goToNode(node: MoveNode | null | undefined): boolean {
    if (!node || node === this.currentNode) return false;
    this.currentNode = node;
    return true;
  }

  goToStart(): boolean { return this.goToNode(this.root); }

  goBack(): boolean {
    if (!this.currentNode.parent) return false;
    this.currentNode = this.currentNode.parent;
    return true;
  }

  goForward(): boolean {
    if (this.currentNode.children.length === 0) return false;
    this.currentNode = this.currentNode.children[0]!;
    return true;
  }

  goToEnd(): boolean {
    let changed = false;
    while (this.currentNode.children.length > 0) {
      this.currentNode = this.currentNode.children[0]!;
      changed = true;
    }
    return changed;
  }

  goToVariation(index: number): boolean {
    if (index < 0 || index >= this.currentNode.children.length) return false;
    this.currentNode = this.currentNode.children[index]!;
    return true;
  }

  addMove(x: number, y: number, color: MoveColor): MoveNode {
    for (const child of this.currentNode.children) {
      if (child.move && child.move.x === x && child.move.y === y && child.move.color === color) {
        this.currentNode = child;
        return child;
      }
    }
    const node = new MoveNode({ x, y, color }, this.currentNode);
    this.currentNode.children.push(node);
    this.currentNode = node;
    return node;
  }

  deleteNode(node: MoveNode): boolean {
    if (node.isRoot || !node.parent) return false;
    const parent = node.parent;
    const idx = parent.children.indexOf(node);
    if (idx === -1) return false;

    let cur: MoveNode | null = this.currentNode;
    while (cur) {
      if (cur === node) {
        this.currentNode = parent;
        break;
      }
      cur = cur.parent;
    }
    parent.children.splice(idx, 1);
    return true;
  }

  promoteVariation(node: MoveNode): boolean {
    if (!node.parent || !node.isVariation) return false;
    const parent = node.parent;
    const idx = parent.children.indexOf(node);
    if (idx <= 0) return false;
    parent.children.splice(idx, 1);
    parent.children.unshift(node);
    return true;
  }

  getPath(node: MoveNode = this.currentNode): MoveNode[] {
    const path: MoveNode[] = [];
    let cur: MoveNode | null = node;
    while (cur && !cur.isRoot) {
      path.unshift(cur);
      cur = cur.parent;
    }
    return path;
  }

  getBoardState(node: MoveNode = this.currentNode): { board: number[][]; lastMove: { x: number; y: number } | null } {
    const size = this.boardSize;
    const board: number[][] = Array.from({ length: size }, () => new Array<number>(size).fill(0));
    for (const w of this.walls) {
      if (w.x >= 0 && w.x < size && w.y >= 0 && w.y < size) board[w.y]![w.x] = -1;
    }
    for (const p of this.portals) {
      if (p.a && p.a.x >= 0 && p.a.x < size && p.a.y >= 0 && p.a.y < size) board[p.a.y]![p.a.x] = -2;
      if (p.b && p.b.x >= 0 && p.b.x < size && p.b.y >= 0 && p.b.y < size) board[p.b.y]![p.b.x] = -2;
    }
    let lastMove: { x: number; y: number } | null = null;
    for (const n of this.getPath(node)) {
      const m = n.move;
      if (m && m.x >= 0 && m.x < size && m.y >= 0 && m.y < size) {
        board[m.y]![m.x] = m.color === 'BLACK' ? 1 : 2;
        lastMove = { x: m.x, y: m.y };
      }
    }
    return { board, lastMove };
  }

  getNextColor(): MoveColor {
    if (!this.currentNode.move) return 'BLACK';
    return this.currentNode.move.color === 'BLACK' ? 'WHITE' : 'BLACK';
  }

  isCellAvailable(x: number, y: number): boolean {
    const { board } = this.getBoardState();
    return !!board[y] && board[y]![x] === 0;
  }

  static fromMoveHistory(moves: TreeMove[], opts: MoveTreeOpts = {}): MoveTree {
    const tree = new MoveTree(opts);
    for (const m of moves) tree.addMove(m.x, m.y, m.color);
    tree.goToStart();
    return tree;
  }

  toJSON(): SerializedMoveTree {
    const serialize = (node: MoveNode): SerializedMoveNode => {
      const obj: SerializedMoveNode = { move: node.move };
      if (node.comment) obj.comment = node.comment;
      if (node.children.length > 0) obj.children = node.children.map(serialize);
      return obj;
    };
    return { boardSize: this.boardSize, walls: this.walls, portals: this.portals, tree: serialize(this.root) };
  }

  static fromJSON(data: SerializedMoveTree): MoveTree {
    const tree = new MoveTree({ boardSize: data.boardSize, walls: data.walls || [], portals: data.portals || [] });
    const build = (obj: SerializedMoveNode, parent: MoveNode): MoveNode => {
      const node = new MoveNode(obj.move, parent);
      if (obj.comment) node.comment = obj.comment;
      if (obj.children) {
        for (const childObj of obj.children) node.children.push(build(childObj, node));
      }
      return node;
    };
    if (data.tree?.children) {
      for (const childObj of data.tree.children) tree.root.children.push(build(childObj, tree.root));
    }
    return tree;
  }
}
