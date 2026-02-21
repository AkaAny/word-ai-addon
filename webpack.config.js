/* eslint-disable no-undef */

const path = require("path");
const fs = require("fs");
const devCerts = require("office-addin-dev-certs");
const CopyWebpackPlugin = require("copy-webpack-plugin");
const HtmlWebpackPlugin = require("html-webpack-plugin");
const { forwardRequest } = require("./scripts/antigravity-proxy.js");

const urlDev = "https://localhost:3000/";
const urlProdDefault = "https://stgeminiforword.z13.web.core.windows.net/";

async function getHttpsOptions() {
  if (process.env.USE_MKCERT === "1") {
    const certPath = path.join(__dirname, "localhost+2.pem");
    const keyPath = path.join(__dirname, "localhost+2-key.pem");
    if (fs.existsSync(certPath) && fs.existsSync(keyPath)) {
      return {
        cert: fs.readFileSync(certPath),
        key: fs.readFileSync(keyPath),
      };
    }
  }
  const httpsOptions = await devCerts.getHttpsServerOptions();
  return { ca: httpsOptions.ca, key: httpsOptions.key, cert: httpsOptions.cert };
}

module.exports = async (env, options) => {
  const dev = options.mode === "development";
  // Use env.urlProd if provided, otherwise use default prod URL
  const urlProd = env.urlProd || urlProdDefault;
  const config = {
    devtool: "source-map",
    entry: {
      polyfill: {
        import: ["core-js/stable", "regenerator-runtime/runtime"],

      },
      taskpane: ["./src/taskpane/taskpane.js", "./src/taskpane/taskpane.html"],
      commands: "./src/commands/commands.js",
    },
    output: {
      clean: true,
    },
    resolve: {
      extensions: [".html", ".js"],
    },
    module: {
      rules: [
        {
          test: /\.css$/,
          use: ["style-loader", "css-loader"],
        },
        {
          test: /\.js$/,
          exclude: /node_modules/,
          use: {
            loader: "babel-loader",
          },
        },
        {
          test: /\.html$/,
          exclude: /node_modules/,
          use: "html-loader",
        },
        {
          test: /\.(png|jpg|jpeg|gif|ico)$/,
          type: "asset/resource",
          generator: {
            filename: "assets/[name][ext][query]",
          },
        },
      ],
    },
    plugins: [
      new HtmlWebpackPlugin({
        filename: "taskpane.html",
        template: "./src/taskpane/taskpane.html",
        chunks: ["polyfill", "taskpane"],
      }),
      new CopyWebpackPlugin({
        patterns: [
          {
            from: "assets/*",
            to: "assets/[name][ext][query]",
          },
          {
            from: "src/taskpane/taskpane.css",
            to: "taskpane.css",
          },
          {
            from: "src/shortcuts.json",
            to: "shortcuts.json",
          },
          {
            from: "manifest*.xml",
            to: "[name]" + "[ext]",
            transform(content) {
              if (dev) {
                return content;
              } else {
                return content.toString().replace(new RegExp(urlDev, "g"), urlProd);
              }
            },
          },
        ],
      }),
      new HtmlWebpackPlugin({
        filename: "commands.html",
        template: "./src/commands/commands.html",
        chunks: ["polyfill", "commands"],
      }),
    ],
    devServer: {
      hot: true, // Enable HMR
      headers: {
        "Access-Control-Allow-Origin": "*",
      },
      server: {
        type: "https",
        options: env.WEBPACK_BUILD || options.https !== undefined ? options.https : await getHttpsOptions(),
      },
      port: process.env.npm_package_config_dev_server_port || 3000,
      setupMiddlewares: (middlewares, devServer) => {
        const proxyMiddleware = (req, res, next) => {
          if (req.method === "GET" || req.method === "POST") {
            forwardRequest(req, res);
            return;
          }
          next();
        };
        middlewares.unshift({
          name: "antigravity-proxy",
          path: "/api/antigravity-proxy",
          middleware: proxyMiddleware,
        });
        return middlewares;
      },
    },
  };

  return config;
};
