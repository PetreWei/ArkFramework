#include "../src/app/runtime_layout.h"
int main(int argc,char** argv) {
    if (argc != 2) return 2;
    try { return ark::layout::consolidate(argv[1]) ? 0 : 1; }
    catch (...) { return 2; }
}
