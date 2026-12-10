# ETCHDIEL-TRAFFIC-LIGHT-SIMULATION

PROJECT 6: Traffic Light Controller (Three-State FSM) 

1. Project overview
Design a simple traffic light controller with three states: GREEN, YELLOW, and RED. The controller changes state on each rising clock edge. This is a teaching model, not a real road-safety controller.

2. Learning objectives
• Understand a finite-state machine (FSM). 
• Represent states using localparam constants. 
• Use a clocked state register and combinational output logic. 
• Explain the repeating state sequence. 

3. Inputs and outputs
________________________________________________________________________
|  Signal     |    Direction     |     Meaning                         |
|  CLK        |    INPUT         |     Clock that advances the state.  |
|  RESET      |    INPUT         |     Active-high reset to GREEN.     |
|  RED        |    OUTPUT        |     Turns on in RED state.          |
|  YELLOW     |    OUTPUT        |     Turns on in YELLOW state.       |
|  GREEN      |    OUTPUT        |     Turns on in GREEN state.        |
________________________________________________________________________

4. Design explanation 
An FSM has a limited number of named states and rules for moving between them. Here the sequence is GREEN → YELLOW → RED → GREEN. The state register remembers the current state. Output logic turns on exactly one light for each state. 

9. Group activity and submission 
• Draw a state diagram with three circles and directed arrows. 
• Prepare a state table listing current state, next state, and outputs. 
• Run the testbench and identify the clock edge where each transition occurs. 
• Explain why all three outputs are first assigned zero in the output block. 

10. Extension challenge Add a pedestrian-request input and a WALK state. Define clearly when the request is accepted and how the controller returns to the normal sequence. 

