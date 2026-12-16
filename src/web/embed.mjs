import {readFileSync, writeFileSync} from "node:fs"
import {join} from "node:path"
import {fileURLToPath} from "node:url"

const [bundle, output, version] = process.argv.slice(2)
const web = fileURLToPath(new URL(".", import.meta.url))
const read = (root, file) => readFileSync(join(root, file), "utf8")
const page = read(web, "workbench.html").replaceAll("@RELEASE@", version)
  + '<style>' + read(web, "workbench.css") + '\n' + read(bundle, "shell.css")
  + '</style><script nonce="arkpreview">"use strict";\n' + read(bundle, "shell.js")
  + '</script></body></html>'
// Separate literals avoid the MSVC limit on a single string.
const chunks = page.match(/[\s\S]{1,4000}/gu)
if (page.includes(')ark"')) throw Error("Embedded delimiter collision")
writeFileSync(output, `#include <string>
#include <string_view>
namespace ark::web {
std::string_view page() {
    static const auto html = [] {
        std::string s;
        s.reserve(${Buffer.byteLength(page)});
${chunks.map(c => '        s += R"ark(' + c + ')ark";').join('\n')}
        return s;
    }();
    return html;
}
}
`)
