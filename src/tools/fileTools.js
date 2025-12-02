export const list_files_tool = {
    name: "list_files",
    description: "",
    input_schema: {
        type: "object",
        required: ["path"],
        properties: {
            path: {
                type: "string",
                default: "/",
                description: ""
            },
            recursive: {
                type: "boolean",
                default: false,
                description: ""
            }
        },
    },
};
export const read_file_tool = {
    name: "read_file",
    description: "",
    input_schema: {
        type: "object",
        required: ["path"],
        properties: {
            path: {
                type: "string",
                default: "/",
                description: ""
            },
            max_lines: {
                type: "number",
                default: 200,
                description: ""
            },
            skip_lines: {
                type: "number",
                default: 0,
                description: ""
            }
        },
    },
};
