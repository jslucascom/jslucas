		(function () {
			const WALL_THICKNESS = 80;
			const MATTER_CONTAINER = document.querySelector("#container");
			const MATTER_HELPER = document.querySelector("#helper");

			// Matter aliases
			const Engine = Matter.Engine,
				Render = Matter.Render,
				Runner = Matter.Runner,
				Bodies = Matter.Bodies,
				World = Matter.World,
				Composite = Matter.Composite,
				Body = Matter.Body,
				Vector = Matter.Vector;

			let engine = Engine.create();
			let render = Render.create({
				element: MATTER_HELPER,
				engine: engine,
				background: "transparent",
				options: {
					width: MATTER_CONTAINER.offsetWidth,
					height: MATTER_CONTAINER.offsetHeight,
					wireframes: false
				}
			});

let domBodies = Array.from(
    document.querySelectorAll(".menu__item")
);

shuffle(domBodies);

function shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
}
			let matterBodies = {}; // keyed by Matter body id
			let runner, leftWall, rightWall, ground;

			// Set initial gravity (increased for harder fall)
			engine.world.gravity.y = 1.5;

			init();

			function init() {
				createBounds();
				Composite.add(engine.world, [leftWall, rightWall, ground]);
				Render.run(render);
				runner = Runner.create();
				Runner.run(runner, engine);
				createMatterBodies();
				World.add(engine.world, Object.values(matterBodies));
				window.requestAnimationFrame(updateElementPositions);
				window.addEventListener("resize", handleResize);

				// Make elements selectable
				domBodies.forEach((domBody) => {
					domBody.addEventListener("click", function () {
						domBody.classList.toggle("selected");
						let matterBody = matterBodies[domBody.id];
						if (matterBody) {
							// Apply a little upward and sideways force on click (reduced for heavier items)
							Body.applyForce(matterBody, matterBody.position, {
								x: (Math.random() - 0.5) * 0.01,
								y: -0.01
							});
						}
					});
				});

				// Items fall once and stay as a pile - no cycle
			}

			// Create boundaries within the container
			function createBounds() {
				ground = Bodies.rectangle(
					MATTER_CONTAINER.offsetWidth / 2,
					MATTER_CONTAINER.offsetHeight + WALL_THICKNESS / 2,
					MATTER_CONTAINER.offsetWidth * 10,
					WALL_THICKNESS,
					{ isStatic: true }
				);

				leftWall = Bodies.rectangle(
					-WALL_THICKNESS / 2,
					MATTER_CONTAINER.offsetHeight / 2,
					WALL_THICKNESS,
					MATTER_CONTAINER.offsetHeight * 5,
					{ isStatic: true }
				);

				rightWall = Bodies.rectangle(
					MATTER_CONTAINER.offsetWidth + WALL_THICKNESS / 2,
					MATTER_CONTAINER.offsetHeight / 2,
					WALL_THICKNESS,
					MATTER_CONTAINER.offsetHeight * 5,
					{ isStatic: true }
				);
			}

			// Create Matter bodies for each DOM element
			function createMatterBodies() {
				domBodies.forEach(function (domBody) {
					let rect = domBody.getBoundingClientRect();
					let matterBody = Bodies.rectangle(
						MATTER_CONTAINER.offsetWidth / 2,
						-rect.height, // Start above the container
						rect.width,
						rect.height,
{
    chamfer: { radius: rect.height / 2 },
    restitution: 0,
    density: 0.005,
    angle: (Math.random() - 0.5) * Math.PI,
    friction: 0.9,
    frictionStatic: 2,
    frictionAir: 0.06
}
					);
					// Link the DOM element with its Matter body
					domBody.id = matterBody.id;
					matterBodies[matterBody.id] = matterBody;
				});
			}

			// Update DOM element positions and rotation based on their Matter bodies

function updateElementPositions() {
    domBodies.forEach((domBody) => {
        const matterBody = matterBodies[domBody.id];

        if (matterBody) {
            const x = matterBody.position.x - domBody.offsetWidth / 2;
            const y = matterBody.position.y - domBody.offsetHeight / 2;

            domBody.style.transform =
                `translate(${x}px, ${y}px) ` +
                `rotate(${matterBody.angle}rad)`;
        }
    });

    window.requestAnimationFrame(updateElementPositions);
}


			// Handle window resize events
			function handleResize() {
				render.canvas.width = MATTER_CONTAINER.offsetWidth;
				render.canvas.height = MATTER_CONTAINER.offsetHeight;
				Matter.Render.setPixelRatio(render, window.devicePixelRatio);

				Body.setPosition(
					ground,
					Vector.create(
						MATTER_CONTAINER.offsetWidth / 2,
						MATTER_CONTAINER.offsetHeight + WALL_THICKNESS / 2
					)
				);

				Body.setPosition(
					leftWall,
					Vector.create(-WALL_THICKNESS / 2, MATTER_CONTAINER.offsetHeight / 2)
				);

				Body.setPosition(
					rightWall,
					Vector.create(MATTER_CONTAINER.offsetWidth + WALL_THICKNESS / 2, MATTER_CONTAINER.offsetHeight / 2)
				);
			}
		})();