"""Expand question records into question-first, cumulative solution slides."""
import argparse
import json
from pathlib import Path


def expand(data):
    questions = data.get('questions')
    if not isinstance(questions, list) or not questions:
        raise ValueError('questions must be a nonempty list')
    slides = []
    for i, q in enumerate(questions, 1):
        for field in ('prompt', 'body', 'translation', 'source'):
            if not isinstance(q.get(field), str) or not q[field].strip():
                raise ValueError(f'Question {i}: missing {field}')
        if q.get('origin') not in ('generated', 'extracted', 'adapted'):
            raise ValueError(f'Question {i}: invalid origin')
        steps = q.get('steps')
        if not isinstance(steps, list) or not 1 <= len(steps) <= 4:
            raise ValueError(f'Question {i}: the compact renderer supports 1–4 steps; use a custom layout, never drop steps')
        for step in steps:
            if any(not isinstance(step.get(k), str) or not step[k].strip() for k in ('text', 'zh')):
                raise ValueError(f'Question {i}: each step needs text and zh')
        base = {k: q[k] for k in ('prompt', 'body', 'translation', 'origin', 'source')}
        base.update(layout='cumulative', rowCount=len(steps))
        title = q.get('title', f'Example {i}')
        for n in range(len(steps) + 1):
            # Keep only revealed content, including notes, on each slide.
            slides.append(dict(base, title=title if n == 0 else f'{title}: Solution {n}', steps=steps[:n]))
    result = {'slides': slides}
    if data.get('topicTitle'):
        result['topicTitle'] = data['topicTitle']
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--input', required=True)
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    output = Path(args.output)
    if output.exists():
        raise FileExistsError(output)
    data = json.loads(Path(args.input).read_text(encoding='utf-8-sig'))
    result = expand(data)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f"Expanded {len(data['questions'])} questions into {len(result['slides'])} content slides")
