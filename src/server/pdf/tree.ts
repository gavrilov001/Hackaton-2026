import type { Block } from './headings'

export type SectionNode = {
  title: string
  level: number
  content: string
  pageStart: number
  pageEnd: number
  children: SectionNode[]
}

/** Turns the flat list of headings and text lines into a section tree. */
export function buildTree(blocks: Block[]) {
  const roots: SectionNode[] = []
  const stack: { node: SectionNode; rank: number }[] = []

  const open = (title: string, rank: number, page: number) => {
    while (stack.length && stack[stack.length - 1].rank >= rank) stack.pop()
    const parent = stack.at(-1)?.node
    const node: SectionNode = {
      title,
      level: parent ? parent.level + 1 : 1,
      content: '',
      pageStart: page,
      pageEnd: page,
      children: [],
    }
    const siblings = parent ? parent.children : roots
    siblings.push(node)
    stack.push({ node, rank })
    return node
  }

  for (const block of blocks) {
    if (block.level) {
      open(block.text, block.level, block.page)
    } else {
      // text before the first heading
      const node = stack.at(-1)?.node ?? open('Вовед', 1, block.page)
      node.content += (node.content ? '\n' : '') + block.text
    }
    for (const { node } of stack) node.pageEnd = block.page
  }
  return roots
}
