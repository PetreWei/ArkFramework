"""Extract optional, local-only dialogue for the Intelligence panel."""
from collections import defaultdict
from hashlib import sha256
import re
from build_previews import read, write


ATTR = re.compile(r'(\w+)\s*=\s*(?:"([^"]*)"|([^,\s)]+))')
TAG = re.compile(r'<(?:[@$][^>]*|/[^>]*)>')
COMMAND = re.compile(r'^\[(\w+)(.*?)\]\s*(.*)$')


def parse_script(source, speakers):
    lines = []
    for row in re.sub(r'\\\s*\r?\n\s*', ' ', source).splitlines():
        row = row.strip()
        if not row or row.startswith(('//', '#')):
            continue
        match = COMMAND.match(row)
        command, args, text = match.groups() if match else ('', '', row)
        kind = command.lower()
        if kind not in ('', 'name', 'tutorial', 'popupdialog', 'decision', 'multiline', 'predicate'):
            continue
        attrs = {k.lower(): a or b or '' for k, a, b in ATTR.findall(command + args)}
        line = {}
        if kind == 'decision':
            text = attrs.get('options', '').replace(';', '\n')
            line['choice'] = True
        if kind == 'predicate':
            continue
        if kind in ('tutorial', 'popupdialog'):
            line['hint'] = True
            avatar = attrs.get('dialoghead', '').removeprefix('$avatar_')
            if avatar in speakers:
                line['speaker'] = speakers[avatar]
            focus = [attrs.get('focus' + k) for k in ('x', 'y', 'width', 'height')]
            if all(v and re.fullmatch(r'-?\d+(?:\.\d+)?', v) for v in focus):
                line['focus'] = [float(v) for v in focus]
                line['circle'] = attrs.get('focusstyle') == 'HighlightCircle'
                line['anchor'] = attrs.get('anchor', 'Center')
        if attrs.get('name'):
            line['speaker'] = TAG.sub('', attrs['name'])
        text = text.replace('\\n', '\n').strip()
        if not text:
            continue
        line['parts'] = [TAG.sub('', p) for p in re.split(r'<@tu\.kw>(.*?)</>', text)]
        lines.append(line)
    return lines


class Briefings:
    def __init__(self, data, out):
        self.out = out
        self.roots = {}
        self.cache = {}
        self.events = defaultdict(list)
        for entry in read(data / 'excel/story_table.json').values():
            trigger = entry.get('trigger') or {}
            phase = {'BEFORE_BATTLE': 'before', 'AFTER_BATTLE': 'after'}.get(trigger.get('type'))
            if phase and not entry.get('disabled') and not trigger.get('useRegex'):
                self.events[trigger.get('key')].append(dict(phase=phase, key=entry['id']))

    def locale(self, lang, excel):
        speakers = {key.split('_', 2)[2]: v['name'] for key, v in read(excel / 'character_table.json').items()
                    if key.startswith('char_') and key.count('_') >= 2}
        self.roots[lang] = (excel.parent / 'story', speakers)

    def scripts(self, key):
        if key in self.cache:
            return self.cache[key]
        result = self.cache[key] = {}
        if not key or not re.fullmatch(r'[\w/-]+', key) or key.startswith('/'):
            return result
        token = sha256(key.encode()).hexdigest()[:24]
        for lang, (root, speakers) in self.roots.items():
            file = root / (key + '.txt')
            if not file.is_file():
                continue
            lines = parse_script(file.read_text(encoding='utf-8-sig'), speakers)
            if lines:
                name = 'brief-' + lang + '-' + token
                write(self.out / ('stage-' + name + '.json'), dict(lines=lines))
                result[lang] = name
        return result

    def stage(self, stage, level):
        events = []
        for wi, wave in enumerate(level.get('waves') or [], 1):
            for fi, fragment in enumerate(wave.get('fragments') or [], 1):
                for action in fragment.get('actions') or []:
                    if action and action.get('actionType') == 'STORY' and action.get('key'):
                        events.append(dict(phase='during', key=action['key'], wave=wi,
                                           fragment=fi, delay=action.get('preDelay') or 0))
        events.extend(self.events.get(stage, []))
        return [dict(event, files=files) for event in events if (files := self.scripts(event['key']))]

