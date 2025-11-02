document.addEventListener('DOMContentLoaded', () => {

    const orderInput = document.getElementById('order');
    let ORDER = parseInt(orderInput.value, 10);

    orderInput.addEventListener('change', () => {
        ORDER = parseInt(orderInput.value, 10);
        const values = valueList.value.split(',').map(v => v.trim()).filter(v => v);
        generateStates(values);
    });
    const treeContainer = document.getElementById('tree-container');
    const valueInput = document.getElementById('value');
    const insertButton = document.getElementById('insert');
    const deleteButton = document.getElementById('delete');
    const valueList = document.getElementById('value-list');
    const nextButton = document.getElementById('next');
    const prevButton = document.getElementById('prev');
    const resetButton = document.getElementById('reset');

    let history = [];
    let currentStep = -1;
    let lines = [];

    function deepClone(obj) {
        return JSON.parse(JSON.stringify(obj));
    }

    function createNode(isLeaf = false) {
        return {
            id: `node-${Math.random().toString(36).substr(2, 9)}`,
            keys: [],
            children: [],
            parent: null,
            isLeaf: isLeaf,
            next: null,
        };
    }

    function redraw() {
        treeContainer.innerHTML = '';
        lines.forEach(line => line.remove());
        lines = [];

        if (currentStep < 0 || history.length === 0) {
            return;
        }

        const state = history[currentStep];
        const nodeMap = new Map(Object.entries(state.nodes));
        const root = nodeMap.get(state.rootId);

        if (!root) return;

        const levelMap = new Map();

        function assignLevels(node, level) {
            if (!node) return;
            if (!levelMap.has(level)) {
                levelMap.set(level, []);
            }
            levelMap.get(level).push(node);
            if (!node.isLeaf) {
                node.children.forEach(childId => {
                    assignLevels(nodeMap.get(childId), level + 1);
                });
            }
        }

        assignLevels(root, 0);

        const domNodeMap = new Map();

        for (const [level, nodes] of levelMap.entries()) {
            const levelDiv = document.createElement('div');
            levelDiv.classList.add('level');
            nodes.forEach(node => {
                const nodeDiv = document.createElement('div');
                nodeDiv.classList.add('node');
                if (node.isLeaf) nodeDiv.classList.add('leaf');
                nodeDiv.id = node.id;

                node.keys.forEach(key => {
                    const keySpan = document.createElement('span');
                    keySpan.textContent = key;
                    nodeDiv.appendChild(keySpan);
                });

                levelDiv.appendChild(nodeDiv);
                domNodeMap.set(node.id, nodeDiv);
            });
            treeContainer.appendChild(levelDiv);
        }

        for (const [nodeId, node] of nodeMap.entries()) {
            const nodeDiv = domNodeMap.get(nodeId);
            if (!node.isLeaf) {
                node.children.forEach(childId => {
                    const childDiv = domNodeMap.get(childId);
                    if (nodeDiv && childDiv) {
                        lines.push(new LeaderLine(nodeDiv, childDiv, { startSocket: 'bottom', endSocket: 'top' }));
                    }
                });
            }
            if (node.isLeaf && node.next) {
                const nextNodeDiv = domNodeMap.get(node.next);
                if (nodeDiv && nextNodeDiv) {
                    lines.push(new LeaderLine(nodeDiv, nextNodeDiv, { color: 'gray', startSocket: 'right', endSocket: 'left', path: 'straight' }));
                }
            }
        }
    }

    function generateStates(values) {
        const initialNode = createNode(true);
        const initialNodeMap = new Map();
        initialNodeMap.set(initialNode.id, initialNode);

        history = [{
            rootId: initialNode.id,
            nodes: Object.fromEntries(initialNodeMap),
            message: "Initial empty B+ Tree"
        }];

        values.forEach(value => {
            const key = parseInt(value, 10);
            if (isNaN(key)) return;

            let currentState = deepClone(history[history.length - 1]);
            let nodeMap = new Map(Object.entries(currentState.nodes));
            let root = nodeMap.get(currentState.rootId);

            // Find leaf
            let leaf = root;
            while (!leaf.isLeaf) {
                let i = 0;
                while (i < leaf.keys.length && key >= leaf.keys[i]) {
                    i++;
                }
                leaf = nodeMap.get(leaf.children[i]);
            }

            // Insert into leaf
            let i = 0;
            while (i < leaf.keys.length && key > leaf.keys[i]) {
                i++;
            }
            leaf.keys.splice(i, 0, key);

            // Split if necessary
            if (leaf.keys.length >= ORDER) {
                const newLeaf = createNode(true);
                const midIndex = Math.floor(ORDER / 2);
                newLeaf.keys = leaf.keys.splice(midIndex);
                newLeaf.parent = leaf.parent;
                newLeaf.next = leaf.next;
                leaf.next = newLeaf.id;
                nodeMap.set(newLeaf.id, newLeaf);

                insertIntoParent(currentState, nodeMap, leaf, newLeaf.keys[0], newLeaf);
            }
            
            currentState.message = `Inserted ${key}`;
            currentState.nodes = Object.fromEntries(nodeMap);
            history.push(currentState);
        });

        currentStep = history.length - 1;
        redraw();
    }

    function findLeaf(nodeMap, root, key) {
        let leaf = root;
        while (!leaf.isLeaf) {
            let i = 0;
            while (i < leaf.keys.length && key >= leaf.keys[i]) {
                i++;
            }
            leaf = nodeMap.get(leaf.children[i]);
        }
        return leaf;
    }

    function minLeafKeys() {
        return Math.ceil((ORDER - 1) / 2);
    }

    function minInternalChildren() {
        return Math.ceil(ORDER / 2);
    }

    function deleteValueFromState(currentState, key) {
        const nodeMap = new Map(Object.entries(currentState.nodes));
        let root = nodeMap.get(currentState.rootId);
        let leaf = findLeaf(nodeMap, root, key);

        // Remove key in leaf if present
        const idx = leaf.keys.indexOf(key);
        if (idx === -1) {
            currentState.message = `Key ${key} not found`;
            currentState.nodes = Object.fromEntries(nodeMap);
            return currentState;
        }
        leaf.keys.splice(idx, 1);

        rebalanceAfterDeletion(currentState, nodeMap, leaf);

        currentState.message = `Deleted ${key}`;
        currentState.nodes = Object.fromEntries(nodeMap);
        return currentState;
    }

    function rebalanceAfterDeletion(state, nodeMap, node) {
        const isRoot = state.rootId === node.id;
        if (isRoot) {
            if (!node.isLeaf && node.children.length === 1) {
                // Make single child the new root
                const childId = node.children[0];
                const child = nodeMap.get(childId);
                child.parent = null;
                state.rootId = child.id;
            }
            return;
        }

        const parent = nodeMap.get(node.parent);
        const idxInParent = parent.children.indexOf(node.id);

        if (node.isLeaf) {
            const minKeys = minLeafKeys();
            if (node.keys.length >= minKeys) return;

            // choose sibling
            const leftSibling = idxInParent > 0 ? nodeMap.get(parent.children[idxInParent - 1]) : null;
            const rightSibling = idxInParent < parent.children.length - 1 ? nodeMap.get(parent.children[idxInParent + 1]) : null;

            // Try merge if possible
            const tryRightMerge = rightSibling && (node.keys.length + rightSibling.keys.length) <= (ORDER - 1);
            const tryLeftMerge = leftSibling && (node.keys.length + leftSibling.keys.length) <= (ORDER - 1);

            if (tryRightMerge) {
                // merge node with right sibling; parent separator at idxInParent
                node.keys = node.keys.concat(rightSibling.keys);
                node.next = rightSibling.next;
                // remove right sibling from parent
                parent.children.splice(idxInParent + 1, 1);
                parent.keys.splice(idxInParent, 1);
                nodeMap.delete(rightSibling.id);
                rebalanceAfterDeletion(state, nodeMap, parent);
                return;
            } else if (tryLeftMerge) {
                // merge left sibling into node
                leftSibling.keys = leftSibling.keys.concat(node.keys);
                leftSibling.next = node.next;
                // remove current node from parent
                parent.children.splice(idxInParent, 1);
                parent.keys.splice(idxInParent - 1, 1);
                nodeMap.delete(node.id);
                rebalanceAfterDeletion(state, nodeMap, parent);
                return;
            }

            // Redistribution
            if (leftSibling && leftSibling.keys.length > minKeys) {
                // borrow last from left
                const borrowed = leftSibling.keys.pop();
                node.keys.unshift(borrowed);
                // update parent separator to reflect new first key of current node
                parent.keys[idxInParent - 1] = node.keys[0];
                return;
            } else if (rightSibling && rightSibling.keys.length > minKeys) {
                // borrow first from right
                const borrowed = rightSibling.keys.shift();
                node.keys.push(borrowed);
                // update parent separator to reflect new first key of right sibling
                parent.keys[idxInParent] = rightSibling.keys[0];
                return;
            }
            // If neither can give, fallback to merge with available sibling (should be handled above)
        } else {
            // Internal node underflow handling
            const minChildren = minInternalChildren();
            if (node.children.length >= minChildren) return;

            const leftSibling = idxInParent > 0 ? nodeMap.get(parent.children[idxInParent - 1]) : null;
            const rightSibling = idxInParent < parent.children.length - 1 ? nodeMap.get(parent.children[idxInParent + 1]) : null;

            const canMergeRight = rightSibling && (node.children.length + rightSibling.children.length) <= ORDER;
            const canMergeLeft = leftSibling && (node.children.length + leftSibling.children.length) <= ORDER;

            if (canMergeRight) {
                // bring down separator key from parent
                const sepKey = parent.keys[idxInParent];
                node.keys.push(sepKey);
                node.keys = node.keys.concat(rightSibling.keys);
                node.children = node.children.concat(rightSibling.children);
                rightSibling.children.forEach(cid => nodeMap.get(cid).parent = node.id);
                // remove right sibling and separator from parent
                parent.children.splice(idxInParent + 1, 1);
                parent.keys.splice(idxInParent, 1);
                nodeMap.delete(rightSibling.id);
                rebalanceAfterDeletion(state, nodeMap, parent);
                return;
            } else if (canMergeLeft) {
                const sepKey = parent.keys[idxInParent - 1];
                leftSibling.keys.push(sepKey);
                leftSibling.keys = leftSibling.keys.concat(node.keys);
                leftSibling.children = leftSibling.children.concat(node.children);
                node.children.forEach(cid => nodeMap.get(cid).parent = leftSibling.id);
                parent.children.splice(idxInParent, 1);
                parent.keys.splice(idxInParent - 1, 1);
                nodeMap.delete(node.id);
                rebalanceAfterDeletion(state, nodeMap, parent);
                return;
            }

            // Redistribution from siblings
            if (leftSibling && leftSibling.children.length > minChildren) {
                // rotate through parent from left sibling
                const borrowedChild = leftSibling.children.pop();
                const borrowedKey = leftSibling.keys.pop();
                // move parent separator down into current node front
                const sepKey = parent.keys[idxInParent - 1];
                node.keys.unshift(sepKey);
                parent.keys[idxInParent - 1] = borrowedKey;
                node.children.unshift(borrowedChild);
                nodeMap.get(borrowedChild).parent = node.id;
                return;
            } else if (rightSibling && rightSibling.children.length > minChildren) {
                // rotate through parent from right sibling
                const borrowedChild = rightSibling.children.shift();
                const borrowedKey = rightSibling.keys.shift();
                const sepKey = parent.keys[idxInParent];
                node.keys.push(sepKey);
                parent.keys[idxInParent] = borrowedKey;
                node.children.push(borrowedChild);
                nodeMap.get(borrowedChild).parent = node.id;
                return;
            }
        }
    }

    function insertIntoParent(state, nodeMap, left, key, right) {
        const parentId = left.parent;
        if (!parentId) {
            const newRoot = createNode();
            newRoot.keys.push(key);
            newRoot.children.push(left.id, right.id);
            nodeMap.set(newRoot.id, newRoot);
            left.parent = newRoot.id;
            right.parent = newRoot.id;
            state.rootId = newRoot.id;
            return;
        }

        const parent = nodeMap.get(parentId);
        let i = 0;
        while (i < parent.keys.length && key > parent.keys[i]) {
            i++;
        }
        parent.keys.splice(i, 0, key);
        parent.children.splice(i + 1, 0, right.id);

        if (parent.children.length > ORDER) {
            const newInternal = createNode();
            const midIndex = Math.floor(ORDER / 2);
            const midKey = parent.keys[midIndex];

            newInternal.keys = parent.keys.splice(midIndex + 1);
            newInternal.children = parent.children.splice(midIndex + 1);
            newInternal.parent = parent.parent;
            
            newInternal.children.forEach(childId => {
                nodeMap.get(childId).parent = newInternal.id;
            });

            nodeMap.set(newInternal.id, newInternal);
            parent.keys.splice(midIndex, 1);

            insertIntoParent(state, nodeMap, parent, midKey, newInternal);
        }
    }

    insertButton.addEventListener('click', () => {
        const value = valueInput.value;
        if (value) {
            const key = parseInt(value, 10);
            if (!isNaN(key)) {
                // If we are at the end of history, append a new state
                if (currentStep === history.length - 1) {
                    const currentState = deepClone(history[currentStep]);
                    const nodeMap = new Map(Object.entries(currentState.nodes));
                    let root = nodeMap.get(currentState.rootId);

                    // Find leaf
                    let leaf = root;
                    while (!leaf.isLeaf) {
                        let i = 0;
                        while (i < leaf.keys.length && key >= leaf.keys[i]) {
                            i++;
                        }
                        leaf = nodeMap.get(leaf.children[i]);
                    }

                    // Insert into leaf
                    let i = 0;
                    while (i < leaf.keys.length && key > leaf.keys[i]) {
                        i++;
                    }
                    leaf.keys.splice(i, 0, key);

                    // Split if necessary
                    if (leaf.keys.length >= ORDER) {
                        const newLeaf = createNode(true);
                        const midIndex = Math.floor(ORDER / 2);
                        newLeaf.keys = leaf.keys.splice(midIndex);
                        newLeaf.parent = leaf.parent;
                        newLeaf.next = leaf.next;
                        leaf.next = newLeaf.id;
                        nodeMap.set(newLeaf.id, newLeaf);

                        insertIntoParent(currentState, nodeMap, leaf, newLeaf.keys[0], newLeaf);
                    }

                    currentState.message = `Inserted ${key}`;
                    currentState.nodes = Object.fromEntries(nodeMap);
                    history.push(currentState);
                    currentStep++;
                } else {
                    // If we are in the middle of history, we need to regenerate states from the current point
                    const currentValues = history.slice(1, currentStep + 1).map(s => parseInt(s.message.split(' ')[1]));
                    currentValues.push(key);
                    generateStates(currentValues);
                }

                redraw();
                valueInput.value = '';
            }
        }
    });

    deleteButton.addEventListener('click', () => {
        const value = valueInput.value;
        if (value) {
            const key = parseInt(value, 10);
            if (!isNaN(key)) {
                if (currentStep === history.length - 1) {
                    const currentState = deepClone(history[currentStep]);
                    const updated = deleteValueFromState(currentState, key);
                    history.push(updated);
                    currentStep++;
                } else {
                    const currentValues = history.slice(1, currentStep + 1).map(s => parseInt(s.message.split(' ')[1])).filter(v => !isNaN(v));
                    // Rebuild by inserting then delete at end
                    generateStates(currentValues);
                    const currentState = deepClone(history[history.length - 1]);
                    const updated = deleteValueFromState(currentState, key);
                    history.push(updated);
                    currentStep = history.length - 1;
                }
                redraw();
                valueInput.value = '';
            }
        }
    });

    nextButton.addEventListener('click', () => {
        if (currentStep < history.length - 1) {
            currentStep++;
            redraw();
        }
    });

    prevButton.addEventListener('click', () => {
        if (currentStep > 0) {
            currentStep--;
            redraw();
        }
    });

    resetButton.addEventListener('click', () => {
        valueList.value = '';
        valueInput.value = '';
        generateStates([]);
    });
    
    valueList.addEventListener('input', () => {
        const values = valueList.value.split(',').map(v => v.trim()).filter(v => v);
        if (values.length > 0) {
            generateStates(values);
        }
    });

    window.addEventListener('resize', () => {
        redraw();
    });

    // Initial setup
    generateStates([]);
    currentStep = 0;
    redraw();
});