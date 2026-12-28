// Cheerio 1.x selectors still expect the node guards removed in domutils 4.
export * from 'domutils-upstream'
export { isTag, isText, isComment, isCDATA, isDocument, hasChildren } from 'domhandler'
