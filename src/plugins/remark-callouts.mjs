const CALLOUT_ALIASES = {
	note: 'note',
	abstract: 'abstract',
	summary: 'abstract',
	tldr: 'abstract',
	info: 'info',
	todo: 'todo',
	tip: 'tip',
	hint: 'tip',
	important: 'tip',
	success: 'success',
	check: 'success',
	done: 'success',
	question: 'question',
	help: 'question',
	faq: 'question',
	warning: 'warning',
	caution: 'warning',
	attention: 'warning',
	failure: 'failure',
	fail: 'failure',
	missing: 'failure',
	danger: 'danger',
	error: 'danger',
	bug: 'bug',
	example: 'example',
	quote: 'quote',
	cite: 'quote',
};

const DEFAULT_TITLES = {
	note: 'Note',
	abstract: 'Abstract',
	info: 'Info',
	todo: 'Todo',
	tip: 'Tip',
	success: 'Success',
	question: 'Question',
	warning: 'Warning',
	failure: 'Failure',
	danger: 'Danger',
	bug: 'Bug',
	example: 'Example',
	quote: 'Quote',
};

const CALLOUT_HEADER_RE = /^\[!([a-zA-Z0-9_-]+)\]([+-])?(?:[ \t]*(?=\r?\n|$)|[ \t]+)/;

/**
 * Splits paragraph children at the first line break so inline formatting
 * (bold, code, links) in the callout title is preserved.
 */
function splitFirstParagraph(children) {
	const titleNodes = [];
	const restNodes = [];
	let foundBreak = false;

	for (const child of children) {
		if (foundBreak) {
			restNodes.push(child);
			continue;
		}

		if (child.type === 'break') {
			foundBreak = true;
			continue;
		}

		if (child.type === 'text') {
			const nlIndex = child.value.search(/\r?\n/);
			if (nlIndex !== -1) {
				const before = child.value.slice(0, nlIndex);
				const after = child.value.slice(nlIndex).replace(/^\r?\n/, '');
				if (before.length > 0) {
					titleNodes.push({ type: 'text', value: before });
				}
				if (after.length > 0) {
					restNodes.push({ type: 'text', value: after });
				}
				foundBreak = true;
				continue;
			}
		}

		titleNodes.push(child);
	}

	return { titleNodes, restNodes };
}

function capitalize(str) {
	if (!str) return '';
	return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
}

function makeElement(tagName, properties, children = []) {
	return {
		type: 'calloutElement',
		data: {
			hName: tagName,
			hProperties: properties,
		},
		children,
	};
}

function transformBlockquote(node) {
	if (!node.children || node.children.length === 0) return null;

	const firstChild = node.children[0];
	if (firstChild.type !== 'paragraph' || !firstChild.children || firstChild.children.length === 0) {
		return null;
	}

	const firstInline = firstChild.children[0];
	if (firstInline.type !== 'text') return null;

	const match = CALLOUT_HEADER_RE.exec(firstInline.value);
	if (!match) return null;

	const rawType = match[1].toLowerCase();
	const fold = match[2] || '';
	const canonicalType = CALLOUT_ALIASES[rawType] || 'note';

	const remainingText = firstInline.value.slice(match[0].length);
	const updatedFirstChildren = [];
	if (remainingText.length > 0) {
		updatedFirstChildren.push({ ...firstInline, value: remainingText });
	}
	updatedFirstChildren.push(...firstChild.children.slice(1));

	const { titleNodes, restNodes } = splitFirstParagraph(updatedFirstChildren);

	const hasTitle = titleNodes.some(
		(n) => n.type !== 'text' || n.value.trim().length > 0
	);
	const finalTitleNodes = hasTitle
		? titleNodes
		: [{ type: 'text', value: DEFAULT_TITLES[canonicalType] || capitalize(rawType) }];

	const bodyNodes = [];
	if (restNodes.length > 0) {
		bodyNodes.push({ type: 'paragraph', children: restNodes });
	}
	bodyNodes.push(...node.children.slice(1));

	// Support nested callouts inside body
	walkAndTransform(bodyNodes);

	const isCollapsible = fold === '-' || fold === '+';
	const wrapperTag = isCollapsible ? 'details' : 'div';
	const headerTag = isCollapsible ? 'summary' : 'div';

	const wrapperProps = {
		className: ['callout', `callout-${canonicalType}`],
		'data-callout': canonicalType,
	};
	if (fold === '+') {
		wrapperProps.open = true;
	}

	const headerChildren = [
		makeElement('span', { className: ['callout-icon'], 'aria-hidden': 'true' }),
		makeElement('span', { className: ['callout-title-inner'] }, finalTitleNodes),
	];
	if (isCollapsible) {
		headerChildren.push(
			makeElement('span', { className: ['callout-fold'], 'aria-hidden': 'true' })
		);
	}

	const wrapperChildren = [
		makeElement(headerTag, { className: ['callout-title'] }, headerChildren),
	];

	if (bodyNodes.length > 0) {
		wrapperChildren.push(
			makeElement('div', { className: ['callout-content'] }, bodyNodes)
		);
	}

	return makeElement(wrapperTag, wrapperProps, wrapperChildren);
}

function walkAndTransform(nodes) {
	if (!Array.isArray(nodes)) return;
	for (let i = 0; i < nodes.length; i++) {
		const child = nodes[i];
		if (!child || typeof child !== 'object') continue;

		if (child.type === 'blockquote') {
			const converted = transformBlockquote(child);
			if (converted) {
				nodes[i] = converted;
				continue;
			}
		}

		if (Array.isArray(child.children)) {
			walkAndTransform(child.children);
		}
	}
}

/**
 * Remark plugin that converts Obsidian-style callouts (> [!info], > [!warning]-, etc.)
 * into styled callout containers and collapsible <details> blocks compatible with MD and MDX.
 */
export default function remarkCallouts() {
	return (tree) => {
		walkAndTransform(tree.children);
	};
}
